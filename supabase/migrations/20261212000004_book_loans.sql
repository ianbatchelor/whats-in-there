-- Book Clubs, step 2: borrowing.
--   * A member asks to borrow a book on the club's shelf, with an optional message.
--   * Whoever can use the book's shelf says yes or no. Yes uses the lending the app already has (who
--     has it, since when, "It's back"), now also tied to the borrower's account, so both sides see it.
--   * The borrower can say they've given it back. The owner's "It's back" closes the loan too.
--   * No due date. After a month the borrower gets one gentle reminder, never repeated.
--   * Requests, answers and returns send a phone notification (the "book_club" kind).
-- Safe to run once. Adds a table, one optional column and functions; existing loans are unchanged.

-- 1. Who has the book, as an account (alongside the name and date lent that are already there).
alter table public.stock_items add column lent_to_user uuid references auth.users on delete set null;
alter table public.stock_items add constraint stock_items_lent_user_needs_name check (lent_to_user is null or lent_to is not null);

-- 2. Asking to borrow, and the loan that follows a yes.
create table public.loan_requests (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references public.book_clubs on delete cascade,
  item_id     uuid not null references public.stock_items on delete cascade,
  requester   uuid not null references auth.users on delete cascade,
  owner       uuid references auth.users on delete set null,     -- who shared it in the club
  message     text check (message is null or char_length(message) between 1 and 300),
  status      text not null default 'asked' check (status in ('asked', 'yes', 'no', 'cancelled', 'returned')),
  created_at  timestamptz not null default now(),
  answered_at timestamptz,
  answered_by uuid references auth.users on delete set null,
  returned_at timestamptz,
  reminded_at timestamptz
);
create index loan_requests_item_idx on public.loan_requests (item_id);
create index loan_requests_requester_idx on public.loan_requests (requester);
create index loan_requests_owner_idx on public.loan_requests (owner);
-- One open request or loan per person per book.
create unique index loan_requests_one_open on public.loan_requests (item_id, requester) where status in ('asked', 'yes');
-- A book is lent to one person at a time.
create unique index loan_requests_one_loan on public.loan_requests (item_id) where status = 'yes';

alter table public.loan_requests enable row level security;
revoke all on public.loan_requests from anon, authenticated;
-- Never read directly: my_loans() gives each side what they need.

-- 3. Notifications for Book Clubs. These are about you (a request for your book, an answer to
-- yours), so they start switched on.
alter table public.notify_follows drop constraint notify_follows_target_kind_check;
alter table public.notify_follows add constraint notify_follows_target_kind_check check (target_kind in ('wish_list', 'list', 'place', 'book_club'));
alter table public.notify_events drop constraint notify_events_target_kind_check;
alter table public.notify_events add constraint notify_events_target_kind_check check (target_kind in ('wish_list', 'list', 'place', 'book_club'));

create or replace function public.notify_default(p_kind text, p_visibility text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_kind in ('wish_list', 'book_club') then 'every'
              when p_kind = 'place' then 'off'
              when p_visibility in ('family', 'group') then 'every'
              else 'off' end;
$$;

-- Tells one person something about a club. "what" is the whole sentence.
create function public.notify_club(p_to uuid, p_club uuid, p_actor uuid, p_what text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notify_events (recipient, target_kind, target_id, actor, what)
  select p_to, 'book_club', p_club, p_actor, left(p_what, 200)
  where p_to is not null and p_to is distinct from p_actor
    and public.wants_notifying(p_to, 'book_club', p_club, public.notify_mode(p_to, 'book_club', p_club));
$$;

create function public.first_name_of(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(split_part(btrim(p.display_name), ' ', 1), ''), 'Someone')
  from (select 1) one left join public.profiles p on p.user_id = p_user;
$$;

-- 4. Changing who has a book any other way (the owner's "It's back", or lending it to someone else
-- by name) ends the account link and closes the loan.
create function public.stock_items_lent_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.lent_to is distinct from old.lent_to and new.lent_to_user is not distinct from old.lent_to_user then
    new.lent_to_user := null;
  end if;
  if new.status <> 'in_stock' then
    new.lent_to_user := null;
  end if;
  return new;
end;
$$;
create trigger stock_items_lent_user before update on public.stock_items
  for each row execute function public.stock_items_lent_user();

create function public.close_loans_on_return()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.lent_to_user is not null and new.lent_to_user is distinct from old.lent_to_user then
    update public.loan_requests set status = 'returned', returned_at = now()
    where item_id = new.id and status = 'yes' and requester = old.lent_to_user;
  end if;
  return null;
end;
$$;
create trigger stock_items_close_loans after update on public.stock_items
  for each row execute function public.close_loans_on_return();

-- 5. Asking.
create function public.ask_to_borrow(p_club uuid, p_item uuid, p_message text default null)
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
  if b.shared_by = uid or public.can_use_place(s.location_id) then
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

-- Withdraws your own request before it's answered.
create function public.cancel_borrow(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
begin
  update public.loan_requests set status = 'cancelled', answered_at = now()
  where id = p_request and requester = uid and status = 'asked';
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- 6. Answering: anyone who can use the book's shelf. Yes lends it to the borrower by name and account.
create function public.answer_borrow(p_request uuid, p_yes boolean)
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
  if not found or s.status <> 'in_stock' or not public.can_use_place(s.location_id) then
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

-- 7. The borrower says it's back. Same as the owner's "It's back", and the owner hears about it.
create function public.give_back(p_request uuid)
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
  select * into r from public.loan_requests where id = p_request and requester = uid and status = 'yes' for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into s from public.stock_items where id = r.item_id for update;
  if found and s.lent_to_user = uid then
    update public.stock_items set lent_to = null, lent_on = null, lent_to_user = null, version = s.version + 1 where id = s.id;
    insert into public.stock_movements (household_id, stock_item_id, actor_user_id, action, quantity_delta, quantity_after, notes)
    values (s.household_id, s.id, uid, 'return'::public.movement_action, 0, s.quantity, s.lent_to);
  end if;
  update public.loan_requests set status = 'returned', returned_at = now() where id = r.id and status = 'yes';
  perform public.notify_club(coalesce(r.answered_by, r.owner), r.club_id, uid,
    public.first_name_of(uid) || ' has given back ' || coalesce(s.product_name, 'your book'));
end;
$$;

-- 8. Both sides of every request and loan you're part of: asked of you (for books on shelves you can
-- use) and asked by you. Names only. Closed ones show for 30 days.
create function public.my_loans()
returns table (
  id uuid, club_id uuid, club_name text, item_id uuid, title text, author text, cover_id bigint,
  side text, other_name text, message text, status text,
  created_at timestamptz, answered_at timestamptz, returned_at timestamptz, lent_on date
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
         case when r.status = 'yes' then s.lent_on end
  from public.loan_requests r
  join public.stock_items s on s.id = r.item_id
  join public.book_clubs c on c.id = r.club_id
  where (r.requester = (select auth.uid())
         or (r.requester <> (select auth.uid()) and public.can_use_place(s.location_id)))
    and (r.status in ('asked', 'yes') or coalesce(r.returned_at, r.answered_at, r.created_at) > now() - interval '30 days')
  order by (r.status = 'asked') desc, (r.status = 'yes') desc, r.created_at desc;
$$;

-- 9. The shelf, as before, plus where you stand with each book (asked, or you have it).
drop function public.book_club_shelf(uuid);
create function public.book_club_shelf(p_club uuid)
returns table (
  item_id uuid, title text, author text, genre text, isbn text, cover_id bigint,
  shared_by uuid, owner_name text, available boolean, rating int, review text, shared_at timestamptz,
  my_request uuid, my_status text, with_me boolean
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
         coalesce(s.lent_to_user = (select auth.uid()), false)
  from public.book_club_books b
  join public.stock_items s on s.id = b.item_id and s.status = 'in_stock'
  left join public.profiles p on p.user_id = b.shared_by
  left join lateral (
    select r.id, r.status from public.loan_requests r
    where r.item_id = s.id and r.requester = (select auth.uid()) and r.status in ('asked', 'yes')
    limit 1
  ) mine on true
  where b.club_id = p_club and public.in_book_club(p_club)
  order by s.product_name;
$$;

-- 10. One gentle reminder a month into a Book Club loan. Called by the notification sender.
create function public.queue_loan_reminders()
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
    where l.status = 'yes' and l.reminded_at is null and l.answered_at < now() - interval '30 days'
    for update of l skip locked
  loop
    perform public.notify_club(r.requester, r.club_id, null,
      'No rush: you''ve had ' || r.product_name || ' from ' || public.first_name_of(r.owner)
      || ' for a month now. Tap "Given back" when it''s home.');
    update public.loan_requests set reminded_at = now() where id = r.id;
  end loop;
end;
$$;

-- The sender already runs notifications_due() at least hourly; it now also queues loan reminders
-- and gives Book Club messages the club's name.
create or replace function public.notifications_due(p_quiet interval default interval '5 minutes')
returns table (
  event_ids  bigint[],
  recipient  uuid,
  target_kind text,
  target_id  uuid,
  actors     text[],
  things     text[],
  total      int,
  took       int,
  list_title text,
  list_kind  text,
  for_user   uuid,
  for_name   text,
  household_id uuid,
  daily      boolean,
  devices    jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notify_events where sent_at < now() - interval '7 days';
  delete from public.notify_reminders_sent where day < current_date - 7;
  perform public.queue_loan_reminders();

  update public.notify_events e set sent_at = now()
  where e.sent_at is null
    and not public.wants_notifying(e.recipient, e.target_kind, e.target_id, public.notify_mode(e.recipient, e.target_kind, e.target_id));

  return query
  with waiting as (
    select e.recipient, e.target_kind, e.target_id,
           array_agg(e.id order by e.id) as ids,
           array_agg(e.what order by e.id) as whats,
           array_agg(e.actor order by e.id) as actor_ids,
           count(*) filter (where e.verb = 'took')::int as took_n,
           max(e.created_at) as newest, min(e.created_at) as oldest,
           public.notify_mode(e.recipient, e.target_kind, e.target_id) = 'daily' as is_daily
    from public.notify_events e
    where e.sent_at is null
    group by e.recipient, e.target_kind, e.target_id
  )
  select w.ids, w.recipient, w.target_kind, w.target_id,
         array(select coalesce(p.display_name, 'Someone') from unnest(w.actor_ids) with ordinality a(id, n)
               left join public.profiles p on p.user_id = a.id
               group by a.id, p.display_name order by min(a.n)),
         w.whats[1:3],
         cardinality(w.ids),
         w.took_n,
         coalesce(ol.title, wl.name, pl.name, bc.name),
         case when w.target_kind = 'wish_list' then wl.kind when w.target_kind = 'place' then pl.type::text
              when w.target_kind = 'book_club' then 'book_club' else 'list' end,
         wl.for_user,
         coalesce(fp.display_name, wl.name),
         wl.household_id,
         w.is_daily,
         (select coalesce(jsonb_agg(jsonb_build_object('token', d.token, 'env', d.apns_env)), '[]'::jsonb)
            from public.push_devices d where d.user_id = w.recipient)
  from waiting w
  left join public.lists ol on w.target_kind = 'list' and ol.id = w.target_id
  left join public.wish_lists wl on w.target_kind = 'wish_list' and wl.id = w.target_id
  left join public.storage_locations pl on w.target_kind = 'place' and pl.id = w.target_id
  left join public.book_clubs bc on w.target_kind = 'book_club' and bc.id = w.target_id
  left join public.profiles fp on fp.user_id = wl.for_user
  left join public.notify_prefs np on np.user_id = w.recipient
  where (case when w.is_daily
              then extract(hour from now() at time zone coalesce(np.time_zone, 'Europe/London')) = 18
              else w.newest < now() - p_quiet or w.oldest < now() - interval '30 minutes' end)
    and not public.in_quiet_hours(now(), coalesce(np.quiet_from, 22), coalesce(np.quiet_to, 8), coalesce(np.time_zone, 'Europe/London'));
end;
$$;

-- Leaving a club withdraws your open requests there; loans already agreed carry on until the book is back.
create or replace function public.leave_book_club(p_club uuid, p_user uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  who uuid := coalesce(p_user, uid);
  org uuid;
  next_org uuid;
begin
  select organiser into org from public.book_clubs where id = p_club for update;
  if not found or not public.in_book_club(p_club) or (who <> uid and org is distinct from uid) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  delete from public.book_club_members where club_id = p_club and user_id = who;
  delete from public.book_club_books where club_id = p_club and shared_by = who;
  update public.loan_requests set status = 'cancelled', answered_at = now()
  where club_id = p_club and status = 'asked' and (requester = who or owner = who);

  if org is null or org = who then
    select m.user_id into next_org from public.book_club_members m
    where m.club_id = p_club order by m.joined_at, m.user_id limit 1;
    if next_org is null then
      delete from public.book_clubs where id = p_club;
    else
      update public.book_clubs set organiser = next_org where id = p_club;
    end if;
  end if;
end;
$$;

-- A club ending takes its requests with it (cascade), but books still out stay lent by name, so
-- nothing goes missing: only the account link ends.
create function public.book_club_ending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.stock_items s set lent_to_user = null
  from public.loan_requests r
  where r.club_id = old.id and r.status = 'yes' and s.id = r.item_id and s.lent_to_user = r.requester;
  return old;
end;
$$;
create trigger book_clubs_ending before delete on public.book_clubs
  for each row execute function public.book_club_ending();

revoke all on function public.notify_club(uuid, uuid, uuid, text), public.first_name_of(uuid),
  public.stock_items_lent_user(), public.close_loans_on_return(), public.queue_loan_reminders(), public.book_club_ending(),
  public.ask_to_borrow(uuid, uuid, text), public.cancel_borrow(uuid), public.answer_borrow(uuid, boolean),
  public.give_back(uuid), public.my_loans(), public.book_club_shelf(uuid) from public, anon, authenticated;
grant execute on function public.ask_to_borrow(uuid, uuid, text), public.cancel_borrow(uuid), public.answer_borrow(uuid, boolean),
  public.give_back(uuid), public.my_loans(), public.book_club_shelf(uuid) to authenticated;
grant execute on function public.queue_loan_reminders() to service_role;
