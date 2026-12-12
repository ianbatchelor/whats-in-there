-- Your own places within a household (part 1): a place can belong to one person.
-- Until now every place belonged to everyone at home, so two people sharing a home couldn't lend each
-- other books through a Book Club ("that's your own book"), and either of them could share the same
-- shelf into clubs. Now a place can have an owner. Everyone at home still sees it (hiding it is part 2),
-- but for Book Clubs it's the owner's: only they share its books and answer borrow requests, and the
-- rest of the household can borrow from it like any club friend. Boxes inside a place follow the place.

alter table public.storage_locations
  add column owner uuid references auth.users on delete set null;

-- Whose a place is: its own owner, or the owner of the place it sits in.
create function public.place_owner(p_location uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(l.owner, p.owner)
  from public.storage_locations l
  left join public.storage_locations p on p.id = l.parent_id
  where l.id = p_location;
$$;

-- Whether a book in this place is yours to share and lend: the place is yours, or it belongs to
-- everyone at home and you can use it.
create function public.book_is_mine(p_location uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when o.owner is null then public.can_use_place(p_location) else o.owner = (select auth.uid()) end
  from (select public.place_owner(p_location) as owner) o;
$$;

-- Say whose a place is (null = everyone at home). Anyone at home can claim an unowned place for
-- themselves or give it to another adult at home; once it's someone's, only they or a household owner
-- can change it. Shares of its books by anyone else stop, and their open asks are withdrawn.
create function public.set_place_owner(p_location uuid, p_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  l public.storage_locations%rowtype;
begin
  select * into l from public.storage_locations where id = p_location and archived_at is null for update;
  if not found or not public.is_member(l.household_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if l.parent_id is not null then
    raise exception 'follows_its_place' using errcode = 'P0001';
  end if;
  if l.owner is not null and l.owner <> uid and not exists (
       select 1 from public.household_members m where m.household_id = l.household_id and m.user_id = uid and m.role = 'owner') then
    raise exception 'not_yours' using errcode = '42501';
  end if;
  if p_owner is not null and not exists (
       select 1 from public.household_members m where m.household_id = l.household_id and m.user_id = p_owner and m.role <> 'family') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.storage_locations set owner = p_owner where id = l.id;

  if p_owner is not null then
    update public.loan_requests r set status = 'cancelled', answered_at = now()
    from public.stock_items s
    where s.id = r.item_id and r.status = 'asked' and r.owner <> p_owner
      and s.location_id in (select id from public.storage_locations where id = l.id or parent_id = l.id);
    delete from public.book_club_books b
    using public.stock_items s
    where s.id = b.item_id and b.shared_by <> p_owner
      and s.location_id in (select id from public.storage_locations where id = l.id or parent_id = l.id);
  end if;
end;
$$;

-- Someone leaving a home doesn't take its places with them: theirs go back to everyone.
create function public.places_back_to_everyone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.storage_locations set owner = null where household_id = old.household_id and owner = old.user_id;
  return null;
end;
$$;
create trigger household_members_places_back after delete on public.household_members
  for each row execute function public.places_back_to_everyone();

-- Book Clubs: "yours" now means the place is yours (or everyone's at home, as before).
create or replace function public.ask_to_borrow(p_club uuid, p_item uuid, p_message text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_account();
  b public.book_club_books%rowtype;
  s public.stock_items%rowtype;
  rid uuid;
begin
  select * into b from public.book_club_books where club_id = p_club and item_id = p_item;
  select * into s from public.stock_items where id = p_item;
  if not public.in_book_club(p_club) or b.item_id is null or s.status <> 'in_stock' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if b.shared_by = uid or public.book_is_mine(s.location_id) then
    raise exception 'own_book' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.loan_requests r where r.item_id = p_item and r.requester = uid and r.status in ('asked', 'yes')) then
    raise exception 'already_asked' using errcode = 'P0001';
  end if;
  insert into public.loan_requests (club_id, item_id, requester, owner, message)
  values (p_club, p_item, uid, b.shared_by, nullif(btrim(coalesce(p_message, '')), ''))
  returning id into rid;
  perform public.notify_club(b.shared_by, p_club, uid,
    public.first_name_of(uid) || ' asked to borrow ' || s.product_name
    || case when s.lent_to is not null then ' (when it''s back)' else '' end);
  return rid;
end;
$$;

create or replace function public.answer_borrow(p_request uuid, p_yes boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  r public.loan_requests%rowtype;
  s public.stock_items%rowtype;
  who text;
begin
  select * into r from public.loan_requests where id = p_request for update;
  if not found or r.status <> 'asked' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into s from public.stock_items where id = r.item_id for update;
  if not found or s.status <> 'in_stock' or not public.book_is_mine(s.location_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if not p_yes then
    update public.loan_requests set status = 'no', answered_at = now(), answered_by = uid where id = r.id;
    perform public.notify_club(r.requester, r.club_id, uid,
      public.first_name_of(uid) || ' can''t lend ' || s.product_name || ' right now');
    return;
  end if;

  if s.lent_to is not null then
    raise exception 'already_lent' using errcode = 'P0001';
  end if;
  who := left(coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.user_id = r.requester), 'Book Club friend'), 60);
  update public.stock_items
  set lent_to = who, lent_on = current_date, lent_to_user = r.requester, version = s.version + 1
  where id = s.id;
  insert into public.stock_movements (household_id, stock_item_id, actor_user_id, action, quantity_delta, quantity_after, notes)
  values (s.household_id, s.id, uid, 'lend'::public.movement_action, 0, s.quantity, who);
  update public.loan_requests set status = 'yes', answered_at = now(), answered_by = uid where id = r.id;
  perform public.notify_club(r.requester, r.club_id, uid,
    public.first_name_of(uid) || ' said yes: ' || s.product_name || ' is yours to borrow');
end;
$$;

create or replace function public.confirm_back(p_request uuid)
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
  if not found or not public.book_is_mine(s.location_id) then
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

create or replace function public.not_back_yet(p_request uuid)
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
  if not found or not exists (select 1 from public.stock_items s where s.id = r.item_id and public.book_is_mine(s.location_id)) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.loan_requests set given_back_at = null where id = r.id;
  select s.product_name into title from public.stock_items s where s.id = r.item_id;
  perform public.notify_club(r.requester, r.club_id, uid,
    public.first_name_of(uid) || ' hasn''t got ' || coalesce(title, 'the book') || ' back yet');
end;
$$;

create or replace function public.share_books(p_club uuid, p_items uuid[], p_share_review boolean default false)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_account();
  n int := 0;
  iid uuid;
begin
  if not public.in_book_club(p_club) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  foreach iid in array coalesce(p_items, '{}') loop
    if not exists (select 1 from public.stock_items s where s.id = iid and s.status = 'in_stock' and public.book_is_mine(s.location_id))
       or not public.is_book(iid) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    insert into public.book_club_books (club_id, item_id, shared_by, share_review)
    values (p_club, iid, uid, coalesce(p_share_review, false))
    on conflict (club_id, item_id) do update set share_review = excluded.share_review
      where public.book_club_books.shared_by = uid;
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function public.unshare_books(p_club uuid, p_items uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
begin
  delete from public.book_club_books b
  using public.stock_items s
  where b.club_id = p_club and b.item_id = any (p_items) and s.id = b.item_id
    and (b.shared_by = uid or public.book_is_mine(s.location_id));
end;
$$;

create or replace function public.my_loans()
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
         or (r.requester <> (select auth.uid()) and public.book_is_mine(s.location_id)))
    and (r.status in ('asked', 'yes') or coalesce(r.returned_at, r.answered_at, r.created_at) > now() - interval '30 days')
  order by (r.status = 'asked') desc, (r.status = 'yes') desc,
           case when r.status = 'asked' then r.created_at end asc,
           r.created_at desc;
$$;

revoke all on function public.place_owner(uuid), public.book_is_mine(uuid), public.set_place_owner(uuid, uuid),
  public.places_back_to_everyone() from public, anon, authenticated;
grant execute on function public.place_owner(uuid), public.book_is_mine(uuid), public.set_place_owner(uuid, uuid) to authenticated;
