-- Sharing again with people you already know.
--
-- Anyone you already share something with (your household and family, people in a place or a
-- group list with you, someone let into one of your present lists, your Book Clubs) shows up as a
-- name to tick on every Share screen. Ticking sends them a "Join?" request. Nothing changes for them
-- until they say yes, and they can say no. Requests show in the app and as a phone notification.
--
-- Four kinds of thing can be shared this way:
--   wish_list  one present list (wish_list_viewers)
--   place      one place (place_members)
--   list       one group list (list_members)
--   club       one Book Club (book_club_members)

create table public.join_requests (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('wish_list', 'place', 'list', 'club')),
  target_id   uuid not null,
  from_user   uuid not null references auth.users on delete cascade,
  to_user     uuid not null references auth.users on delete cascade,
  created_at  timestamptz not null default now(),
  answered_at timestamptz,
  accepted    boolean
);
create unique index join_requests_open_idx on public.join_requests (kind, target_id, to_user) where answered_at is null;
create index join_requests_to_idx on public.join_requests (to_user) where answered_at is null;
create index join_requests_from_idx on public.join_requests (from_user, created_at);

alter table public.join_requests enable row level security;
revoke all on public.join_requests from anon, authenticated;

-- ---------- Who you know ----------

-- People with an email address (not someone just trying the app) who share something with you.
-- Only names you can already see elsewhere in the app.
create function public.people_i_know()
returns table (user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  known as (
    -- Households and family.
    select o.user_id from public.household_members m join public.household_members o on o.household_id = m.household_id, me
    where m.user_id = me.id
    -- Places: people let into a place where you live or that you were let into, and the people
    -- who live where you were let in.
    union
    select pm.user_id from public.place_members pm join public.storage_locations l on l.id = pm.location_id, me
    where public.is_member(l.household_id)
       or exists (select 1 from public.place_members x where x.location_id = pm.location_id and x.user_id = me.id)
    union
    select h.user_id from public.place_members pm join public.storage_locations l on l.id = pm.location_id
      join public.household_members h on h.household_id = l.household_id and h.role <> 'family', me
    where pm.user_id = me.id
    -- Group lists.
    union
    select lm.user_id from public.list_members lm join public.lists l on l.id = lm.list_id, me
    where l.owner = me.id or exists (select 1 from public.list_members x where x.list_id = lm.list_id and x.user_id = me.id)
    union
    select l.owner from public.list_members lm join public.lists l on l.id = lm.list_id, me
    where lm.user_id = me.id
    -- Present lists you were let into, either way round.
    union
    select v.user_id from public.wish_list_viewers v join public.wish_lists l on l.id = v.list_id
    where public.in_family(l.household_id)
    union
    select h.user_id from public.wish_list_viewers v join public.wish_lists l on l.id = v.list_id
      join public.household_members h on h.household_id = l.household_id, me
    where v.user_id = me.id
    -- Book Clubs.
    union
    select o.user_id from public.book_club_members m join public.book_club_members o on o.club_id = m.club_id, me
    where m.user_id = me.id
  )
  select k.user_id from known k join auth.users u on u.id = k.user_id
  where k.user_id <> (select auth.uid()) and u.email is not null;
$$;

-- ---------- What can be shared, and who's already in ----------

-- Whether this person may invite people into this thing (the same rules as making its invitation link).
create function public.can_invite_as(p_kind text, p_target uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_kind
    when 'wish_list' then exists (
      select 1 from public.wish_lists l
      join public.household_members h on h.household_id = l.household_id and h.user_id = p_user and h.role <> 'family'
      where l.id = p_target and l.kind = 'presents' and not l.friend)
    when 'place' then exists (
      select 1 from public.storage_locations l
      join public.household_members h on h.household_id = l.household_id and h.user_id = p_user and h.role <> 'family'
      where l.id = p_target and l.archived_at is null and l.parent_id is null
        and not coalesce(l.only_owner and l.owner is distinct from p_user, false))
    when 'list' then exists (
      select 1 from public.lists l where l.id = p_target and l.owner = p_user and l.visibility = 'group')
    when 'club' then exists (
      select 1 from public.book_clubs c where c.id = p_target and c.organiser = p_user)
    else false end;
$$;

create function public.can_invite_to(p_kind text, p_target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_invite_as(p_kind, p_target, (select auth.uid()));
$$;

-- Whether this person can already see the thing.
create function public.already_in(p_kind text, p_target uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_kind
    when 'wish_list' then exists (
      select 1 from public.wish_lists l
      where l.id = p_target and (l.for_user = p_user
        or exists (select 1 from public.household_members h where h.household_id = l.household_id and h.user_id = p_user)
        or exists (select 1 from public.wish_list_viewers v where v.list_id = l.id and v.user_id = p_user)))
    when 'place' then exists (
      select 1 from public.storage_locations l
      where l.id = p_target and (
        exists (select 1 from public.household_members h where h.household_id = l.household_id and h.user_id = p_user and h.role <> 'family')
        or exists (select 1 from public.place_members pm where pm.location_id = l.id and pm.user_id = p_user)))
    when 'list' then exists (
      select 1 from public.lists l
      where l.id = p_target and (l.owner = p_user
        or exists (select 1 from public.list_members lm where lm.list_id = l.id and lm.user_id = p_user)))
    when 'club' then exists (select 1 from public.book_club_members m where m.club_id = p_target and m.user_id = p_user)
    else false end;
$$;

-- What a request is for, in words: "Michele's present list", "the Garage freezer".
create function public.join_target_name(p_kind text, p_target uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case p_kind
    when 'wish_list' then (
      select coalesce(nullif(split_part(btrim(coalesce(p.display_name, l.name)), ' ', 1), ''), 'Someone') || '''s present list'
      from public.wish_lists l left join public.profiles p on p.user_id = l.for_user where l.id = p_target)
    when 'place' then (select 'the ' || l.name from public.storage_locations l where l.id = p_target)
    when 'list' then (select 'the list ' || l.title from public.lists l where l.id = p_target)
    when 'club' then (select 'the Book Club ' || c.name from public.book_clubs c where c.id = p_target)
  end;
$$;

-- ---------- Asking ----------

-- The people you know who aren't in this thing yet, for its Share screen. "asked" means a request
-- is waiting for their answer.
create function public.people_to_ask(p_kind text, p_target uuid)
returns table (user_id uuid, name text, asked boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select k.user_id, coalesce(p.display_name, 'Someone'),
         exists (select 1 from public.join_requests r
                 where r.kind = p_kind and r.target_id = p_target and r.to_user = k.user_id and r.answered_at is null)
  from public.people_i_know() k
  left join public.profiles p on p.user_id = k.user_id
  where public.can_invite_to(p_kind, p_target)
    and not public.already_in(p_kind, p_target, k.user_id)
    -- Michele never gets asked onto her own present list.
    and not (p_kind = 'wish_list' and exists (select 1 from public.wish_lists l where l.id = p_target and l.for_user = k.user_id))
  order by 2;
$$;

-- Sends "Join?" requests. Returns how many went (people already asked or already in are skipped).
create function public.ask_to_join(p_kind text, p_target uuid, p_users uuid[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_account();
  who uuid;
  rid uuid;
  sent int := 0;
  sentence text;
begin
  if not public.can_invite_to(p_kind, p_target) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if cardinality(coalesce(p_users, '{}')) > 30 then
    raise exception 'too_many_invites' using errcode = 'P0001';
  end if;
  if (select count(*) from public.join_requests where from_user = uid and created_at > now() - interval '1 day')
     + cardinality(coalesce(p_users, '{}')) > 60 then
    raise exception 'too_many_invites' using errcode = 'P0001';
  end if;
  sentence := public.first_name_of(uid) || ' would like to share ' || public.join_target_name(p_kind, p_target) || ' with you';
  foreach who in array coalesce(p_users, '{}') loop
    continue when not exists (select 1 from public.people_to_ask(p_kind, p_target) k where k.user_id = who and not k.asked);
    insert into public.join_requests (kind, target_id, from_user, to_user) values (p_kind, p_target, uid, who)
      returning id into rid;
    insert into public.notify_events (recipient, target_kind, target_id, actor, what)
      values (who, 'invite', rid, uid, left(sentence, 200));
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;

-- Takes back a request that hasn't been answered.
create function public.cancel_join_request(p_kind text, p_target uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_user();
  if not public.can_invite_to(p_kind, p_target) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  delete from public.join_requests
  where kind = p_kind and target_id = p_target and to_user = p_user and answered_at is null;
end;
$$;

-- ---------- Answering ----------

-- Requests waiting for you. Ones whose sender can no longer share the thing are left out.
create function public.my_join_requests()
returns table (id uuid, kind text, target_id uuid, from_name text, what text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.kind, r.target_id, coalesce(p.display_name, 'Someone'), public.join_target_name(r.kind, r.target_id), r.created_at
  from public.join_requests r
  left join public.profiles p on p.user_id = r.from_user
  where r.to_user = (select auth.uid()) and r.answered_at is null and r.created_at > now() - interval '30 days'
    and public.join_target_name(r.kind, r.target_id) is not null
  order by r.created_at desc;
$$;

-- Yes or no. Yes lets you in, as if you'd opened an invitation link from them. Returns the thing's id.
create function public.answer_join_request(p_request uuid, p_yes boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  r public.join_requests%rowtype;
begin
  select * into r from public.join_requests
  where id = p_request and to_user = uid and answered_at is null and created_at > now() - interval '30 days'
  for update;
  if not found then
    raise exception 'invitation_invalid' using errcode = 'P0001';
  end if;
  update public.join_requests set answered_at = now(), accepted = coalesce(p_yes, false) where id = r.id;
  delete from public.notify_events where target_kind = 'invite' and target_id = r.id and sent_at is null;
  if not coalesce(p_yes, false) then
    return r.target_id;
  end if;

  -- The sender must still be allowed to share it.
  if not public.can_invite_as(r.kind, r.target_id, r.from_user) then
    raise exception 'invitation_invalid' using errcode = 'P0001';
  end if;

  if public.already_in(r.kind, r.target_id, uid) then
    return r.target_id;
  end if;
  if r.kind = 'wish_list' then
    if exists (select 1 from public.wish_lists l where l.id = r.target_id and l.for_user = uid) then
      raise exception 'own_list' using errcode = 'P0001';
    end if;
    insert into public.wish_list_viewers (list_id, user_id, added_by) values (r.target_id, uid, r.from_user);
  elsif r.kind = 'place' then
    insert into public.place_members (location_id, user_id, added_by) values (r.target_id, uid, r.from_user);
  elsif r.kind = 'list' then
    insert into public.list_members (list_id, user_id) values (r.target_id, uid);
  elsif r.kind = 'club' then
    perform 1 from public.book_clubs where id = r.target_id for update;
    if (select count(*) from public.book_club_members m where m.club_id = r.target_id) >= 50 then
      raise exception 'club_full' using errcode = 'P0001';
    end if;
    insert into public.book_club_members (club_id, user_id) values (r.target_id, uid);
  end if;
  return r.target_id;
end;
$$;

-- ---------- Phone notifications ----------

alter table public.notify_follows drop constraint notify_follows_target_kind_check;
alter table public.notify_follows add constraint notify_follows_target_kind_check check (target_kind in ('wish_list', 'list', 'place', 'book_club', 'invite'));
alter table public.notify_events drop constraint notify_events_target_kind_check;
alter table public.notify_events add constraint notify_events_target_kind_check check (target_kind in ('wish_list', 'list', 'place', 'book_club', 'invite'));

-- Requests are about you, so they're on unless you've paused notifications.
create or replace function public.notify_default(p_kind text, p_visibility text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_kind in ('wish_list', 'book_club', 'invite') then 'every'
              when p_kind = 'place' then 'off'
              when p_visibility in ('family', 'group') then 'every'
              else 'off' end;
$$;

revoke all on function public.people_i_know(), public.can_invite_as(text, uuid, uuid), public.can_invite_to(text, uuid), public.already_in(text, uuid, uuid),
  public.join_target_name(text, uuid), public.people_to_ask(text, uuid), public.ask_to_join(text, uuid, uuid[]),
  public.cancel_join_request(text, uuid, uuid), public.my_join_requests(), public.answer_join_request(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.people_to_ask(text, uuid), public.ask_to_join(text, uuid, uuid[]),
  public.cancel_join_request(text, uuid, uuid), public.my_join_requests(), public.answer_join_request(uuid, boolean)
  to authenticated;
