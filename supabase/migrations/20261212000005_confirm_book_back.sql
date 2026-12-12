-- Book Clubs: only the owner's side says a book is home. The borrower's "Given back" now asks the
-- owner to confirm (a notification and a "Yes, it's back" button); until then the book stays lent.
-- The owner's own "It's back" on the book still closes the loan straight away.

alter table public.loan_requests add column given_back_at timestamptz;

-- The borrower says they've handed it back. Nothing changes on the owner's shelf yet.
create or replace function public.give_back(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  r public.loan_requests%rowtype;
  title text;
begin
  select * into r from public.loan_requests where id = p_request and requester = uid and status = 'yes' for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if r.given_back_at is not null then
    return;
  end if;
  update public.loan_requests set given_back_at = now() where id = r.id;
  select s.product_name into title from public.stock_items s where s.id = r.item_id;
  -- Whoever shared it hears, and whoever said yes if that was someone else at home.
  perform public.notify_club(r.owner, r.club_id, uid,
    public.first_name_of(uid) || ' says ' || coalesce(title, 'your book') || ' is back. Tap to confirm');
  if r.answered_by is distinct from r.owner then
    perform public.notify_club(r.answered_by, r.club_id, uid,
      public.first_name_of(uid) || ' says ' || coalesce(title, 'your book') || ' is back. Tap to confirm');
  end if;
end;
$$;

-- The owner's side confirms it's home: the same as "It's back" on the book.
create function public.confirm_back(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  r public.loan_requests%rowtype;
  s public.stock_items%rowtype;
begin
  select * into r from public.loan_requests where id = p_request and status = 'yes' for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into s from public.stock_items where id = r.item_id for update;
  if not found or not public.can_use_place(s.location_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if s.lent_to_user = r.requester then
    update public.stock_items set lent_to = null, lent_on = null, lent_to_user = null, version = s.version + 1 where id = s.id;
    insert into public.stock_movements (household_id, stock_item_id, actor_user_id, action, quantity_delta, quantity_after, notes)
    values (s.household_id, s.id, uid, 'return'::public.movement_action, 0, s.quantity, s.lent_to);
  end if;
  update public.loan_requests set status = 'returned', returned_at = now() where id = r.id and status = 'yes';
end;
$$;

-- Not yet back: the owner says they haven't got it, and the borrower's "Given back" is undone.
create function public.not_back_yet(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  r public.loan_requests%rowtype;
  title text;
begin
  select * into r from public.loan_requests where id = p_request and status = 'yes' and given_back_at is not null for update;
  if not found or not exists (select 1 from public.stock_items s where s.id = r.item_id and public.can_use_place(s.location_id)) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.loan_requests set given_back_at = null where id = r.id;
  select s.product_name into title from public.stock_items s where s.id = r.item_id;
  perform public.notify_club(r.requester, r.club_id, uid,
    public.first_name_of(uid) || ' hasn''t got ' || coalesce(title, 'the book') || ' back yet');
end;
$$;

-- my_loans gains given_back_at, so both sides can see a return waiting to be confirmed.
drop function public.my_loans();
create function public.my_loans()
returns table (
  id uuid, club_id uuid, club_name text, item_id uuid, title text, author text, cover_id bigint,
  side text, other_name text, message text, status text,
  created_at timestamptz, answered_at timestamptz, returned_at timestamptz, lent_on date, given_back_at timestamptz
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
         r.given_back_at
  from public.loan_requests r
  join public.stock_items s on s.id = r.item_id
  join public.book_clubs c on c.id = r.club_id
  where (r.requester = (select auth.uid())
         or (r.requester <> (select auth.uid()) and public.can_use_place(s.location_id)))
    and (r.status in ('asked', 'yes') or coalesce(r.returned_at, r.answered_at, r.created_at) > now() - interval '30 days')
  order by (r.status = 'asked') desc, (r.status = 'yes') desc, r.created_at desc;
$$;

-- No month reminder once the borrower has said it's back.
create or replace function public.queue_loan_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select l.id, l.club_id, l.requester, l.owner, s.product_name
    from public.loan_requests l join public.stock_items s on s.id = l.item_id
    where l.status = 'yes' and l.reminded_at is null and l.given_back_at is null and l.answered_at < now() - interval '30 days'
    for update of l skip locked
  loop
    perform public.notify_club(r.requester, r.club_id, null,
      'No rush: you''ve had ' || r.product_name || ' from ' || public.first_name_of(r.owner)
      || ' for a month now. Tap "Given back" when it''s home.');
    update public.loan_requests set reminded_at = now() where id = r.id;
  end loop;
end;
$$;

revoke all on function public.confirm_back(uuid), public.not_back_yet(uuid), public.my_loans() from public, anon, authenticated;
grant execute on function public.confirm_back(uuid), public.not_back_yet(uuid), public.my_loans() to authenticated;
