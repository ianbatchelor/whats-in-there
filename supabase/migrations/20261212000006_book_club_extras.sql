-- Book Clubs, step 3: waiting lists and "who in my Book Clubs has this?".
--   * Waiting list: requests for a book are a queue, oldest first. Anyone can ask while it's out;
--     each person sees their place in line. When a loan ends, the next person and the owner hear
--     about it. No new table: the queue is the open requests (loan_requests with status 'asked').
--   * The catalogue: the books in all your clubs (not your own), with the same fields as the shelf,
--     so a Book Wish List can show "Priya has this in Thursday readers".

-- 1. Your place in line on the shelf, and how many are waiting.
drop function public.book_club_shelf(uuid);
create function public.book_club_shelf(p_club uuid)
returns table (
  item_id uuid, title text, author text, genre text, isbn text, cover_id bigint,
  shared_by uuid, owner_name text, available boolean, rating int, review text, shared_at timestamptz,
  my_request uuid, my_status text, with_me boolean, my_place int, waiting int
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.product_name, s.brand, s.category, s.details->>'isbn', (s.details->>'cover_id')::bigint,
         b.shared_by, coalesce(p.display_name, 'Someone'), s.lent_to is null,
         case when b.share_review then (s.details->>'rating')::int end,
         case when b.share_review then s.details->>'review' end,
         b.shared_at,
         mine.id, mine.status,
         coalesce(s.lent_to_user = (select auth.uid()), false),
         case when mine.status = 'asked' then
           (select count(*)::int from public.loan_requests q
            where q.item_id = s.id and q.status = 'asked' and (q.created_at, q.id) <= (mine.created_at, mine.id)) end,
         (select count(*)::int from public.loan_requests q where q.item_id = s.id and q.status = 'asked')
  from public.book_club_books b
  join public.stock_items s on s.id = b.item_id and s.status = 'in_stock'
  left join public.profiles p on p.user_id = b.shared_by
  left join lateral (
    select r.id, r.status, r.created_at from public.loan_requests r
    where r.item_id = s.id and r.requester = (select auth.uid()) and r.status in ('asked', 'yes')
    limit 1
  ) mine on true
  where b.club_id = p_club and public.in_book_club(p_club)
  order by s.product_name;
$$;

-- 2. my_loans gains each request's place in line, and lists a book's queue oldest first.
drop function public.my_loans();
create function public.my_loans()
returns table (
  id uuid, club_id uuid, club_name text, item_id uuid, title text, author text, cover_id bigint,
  side text, other_name text, message text, status text,
  created_at timestamptz, answered_at timestamptz, returned_at timestamptz, lent_on date, given_back_at timestamptz,
  place_in_line int, book_out boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.club_id, c.name, r.item_id, s.product_name, s.brand, (s.details->>'cover_id')::bigint,
         case when r.requester = (select auth.uid()) then 'borrower' else 'owner' end,
         public.first_name_of(case when r.requester = (select auth.uid()) then r.owner else r.requester end),
         r.message, r.status, r.created_at, r.answered_at, r.returned_at,
         case when r.status = 'yes' then s.lent_on end,
         r.given_back_at,
         case when r.status = 'asked' then
           (select count(*)::int from public.loan_requests q
            where q.item_id = r.item_id and q.status = 'asked' and (q.created_at, q.id) <= (r.created_at, r.id)) end,
         s.lent_to is not null
  from public.loan_requests r
  join public.stock_items s on s.id = r.item_id
  join public.book_clubs c on c.id = r.club_id
  where (r.requester = (select auth.uid())
         or (r.requester <> (select auth.uid()) and public.can_use_place(s.location_id)))
    and (r.status in ('asked', 'yes') or coalesce(r.returned_at, r.answered_at, r.created_at) > now() - interval '30 days')
  order by (r.status = 'asked') desc, (r.status = 'yes') desc,
           case when r.status = 'asked' then r.created_at end asc,
           r.created_at desc;
$$;

-- 3. When a loan ends, the next person in line hears it's back, and so does the owner.
create or replace function public.close_loans_on_return()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  nxt public.loan_requests%rowtype;
  closed int;
begin
  if old.lent_to_user is not null and new.lent_to_user is distinct from old.lent_to_user then
    update public.loan_requests set status = 'returned', returned_at = now()
    where item_id = new.id and status = 'yes' and requester = old.lent_to_user;
    get diagnostics closed = row_count;
    if closed > 0 and new.lent_to is null and new.status = 'in_stock' then
      select * into nxt from public.loan_requests
      where item_id = new.id and status = 'asked' order by created_at, id limit 1;
      if found then
        perform public.notify_club(nxt.requester, nxt.club_id, null,
          new.product_name || ' is back with ' || public.first_name_of(nxt.owner) || ', and you''re first in line');
        perform public.notify_club(nxt.owner, nxt.club_id, null,
          public.first_name_of(nxt.requester) || ' is next in line for ' || new.product_name);
      end if;
    end if;
  end if;
  return null;
end;
$$;

-- 4. Every book in your clubs that isn't yours, for matching against Book Wish Lists. Same fields
-- members see on a shelf.
create function public.book_club_catalogue()
returns table (club_id uuid, club_name text, item_id uuid, title text, author text, isbn text, owner_name text, available boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, s.id, s.product_name, s.brand, s.details->>'isbn', coalesce(p.display_name, 'Someone'), s.lent_to is null
  from public.book_club_members me
  join public.book_clubs c on c.id = me.club_id
  join public.book_club_books b on b.club_id = c.id and b.shared_by <> me.user_id
  join public.stock_items s on s.id = b.item_id and s.status = 'in_stock'
  left join public.profiles p on p.user_id = b.shared_by
  where me.user_id = (select auth.uid())
  limit 5000;
$$;

revoke all on function public.book_club_shelf(uuid), public.my_loans(), public.book_club_catalogue() from public, anon, authenticated;
grant execute on function public.book_club_shelf(uuid), public.my_loans(), public.book_club_catalogue() to authenticated;
