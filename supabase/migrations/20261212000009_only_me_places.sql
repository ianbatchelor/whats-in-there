-- Your own places within a household (part 2): "Only me".
-- A place that belongs to someone can be hidden from everyone else at home: they don't see it, the
-- things in it, their photos, their history or its notifications. Boxes inside follow the place.
-- People the owner lets in from outside (place sharing) still see it, as before.
-- Everything that decides who may use a place already goes through can_use_place(), so that is
-- where the rule lives; the table rules that still asked "do you live here?" now ask can_use_place().

alter table public.storage_locations
  add column only_owner boolean not null default false;

-- Whether a place (or the place a box is in) is private to someone other than p_user.
create function public.place_hidden_from(p_location uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(coalesce(par.only_owner, l.only_owner) and coalesce(l.owner, par.owner) is distinct from p_user, false)
  from public.storage_locations l
  left join public.storage_locations par on par.id = l.parent_id
  where l.id = p_location;
$$;

create or replace function public.can_use_place(p_location uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.storage_locations l
    left join public.storage_locations par on par.id = l.parent_id
    where l.id = p_location
      and ((public.is_member(l.household_id)
            and not coalesce(coalesce(par.only_owner, l.only_owner) and coalesce(l.owner, par.owner) is distinct from (select auth.uid()), false))
           or exists (select 1 from public.place_members pm
                      where pm.user_id = (select auth.uid()) and (pm.location_id = l.id or pm.location_id = l.parent_id)))
  );
$$;

-- Who hears about a place: people at home it isn't hidden from, and people let in.
create or replace function public.place_users(p_place uuid)
returns table (user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id from public.storage_locations l
    join public.household_members m on m.household_id = l.household_id and m.role <> 'family'
    where l.id = p_place and not public.place_hidden_from(l.id, m.user_id)
  union
  select pm.user_id from public.storage_locations l
    join public.place_members pm on pm.location_id = l.id or pm.location_id = l.parent_id
    where l.id = p_place;
$$;

-- ---------- What people can see ----------
alter policy storage_locations_select on public.storage_locations using (public.can_use_place(id));
alter policy storage_locations_update on public.storage_locations
  using (public.is_member(household_id) and public.can_use_place(id)) with check (public.is_member(household_id));
alter policy stock_items_select on public.stock_items using (public.can_use_place(location_id));
alter policy stock_movements_select on public.stock_movements using (public.can_use_item(stock_item_id));
alter policy nfc_tags_select on public.nfc_tags using (public.is_member(household_id) and public.can_use_place(location_id));

-- Photos of things in a private place, and its cover photo, are hidden too.
create function public.photo_hidden(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.stock_items s
                 where s.image_path is not null and split_part(p_name, '/', 1) = s.household_id::text
                   and p_name in (s.image_path, regexp_replace(s.image_path, '(\.[^./]+)$', '.thumb\1'))
                   and not public.can_use_place(s.location_id))
      or exists (select 1 from public.storage_locations l
                 where l.image_path is not null and split_part(p_name, '/', 1) = l.household_id::text
                   and p_name in (l.image_path, regexp_replace(l.image_path, '(\.[^./]+)$', '.thumb\1'))
                   and not public.can_use_place(l.id));
$$;
alter policy item_photos_select on storage.objects
  using (bucket_id = 'item-photos' and (storage.foldername(name))[1] in (
    select m.household_id::text from public.household_members m where m.user_id = (select auth.uid()) and m.role <> 'family')
    and (owner = (select auth.uid()) or not public.photo_hidden(name)));
alter policy item_photos_delete on storage.objects
  using (bucket_id = 'item-photos' and (storage.foldername(name))[1] in (
    select m.household_id::text from public.household_members m where m.user_id = (select auth.uid()) and m.role <> 'family')
    and (owner = (select auth.uid()) or not public.photo_hidden(name)));

-- ---------- Making a place private ----------
-- Only the person a place belongs to can hide it or show it again.
create function public.set_place_private(p_location uuid, p_private boolean)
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
  if not found or not public.is_member(l.household_id) or not public.can_use_place(l.id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if l.parent_id is not null then
    raise exception 'follows_its_place' using errcode = 'P0001';
  end if;
  if l.owner is distinct from uid then
    raise exception 'not_yours' using errcode = '42501';
  end if;
  update public.storage_locations set only_owner = coalesce(p_private, false) where id = l.id;
end;
$$;

-- Changing whose a place is shows it again: a private place is only ever private to its owner.
-- Someone who can't see a private place can't change it either.
create or replace function public.set_place_owner(p_location uuid, p_owner uuid)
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
  if not found or not public.is_member(l.household_id) or not public.can_use_place(l.id) then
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
  update public.storage_locations
  set owner = p_owner, only_owner = only_owner and p_owner is not distinct from l.owner
  where id = l.id;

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

-- Leaving a home: your private places are removed from it and stay hidden (nobody left can see
-- them); places that were merely yours go back to everyone.
create or replace function public.places_back_to_everyone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Boxes in those places go too (released boxes keep the place's owner and privacy).
  update public.storage_locations set archived_at = coalesce(archived_at, now())
  where household_id = old.household_id and owner = old.user_id and only_owner;
  update public.storage_locations set archived_at = coalesce(archived_at, now())
  where household_id = old.household_id and owner = old.user_id and only_owner;
  update public.storage_locations set owner = null
  where household_id = old.household_id and owner = old.user_id and not only_owner;
  return null;
end;
$$;

-- Boxes in a removed place become places of their own. Boxes from a place that belonged to
-- someone stay theirs (and stay private if it was), rather than turning into everyone's.
create or replace function public.release_child_locations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.storage_locations
  set parent_id = null, owner = coalesce(owner, new.owner), only_owner = only_owner or new.only_owner
  where parent_id = new.id;
  return new;
end;
$$;

-- ---------- Sharing a place and its sticker: only people who can see it ----------
create or replace function public.make_place_link(p_location uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  hid uuid;
  raw text;
begin
  select household_id into hid from public.storage_locations where id = p_location and archived_at is null and parent_id is null;
  if hid is null or not public.is_member(hid) or not public.can_use_place(p_location) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  raw := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
  insert into public.place_invites (location_id, token_hash, created_by)
  values (p_location, encode(extensions.digest(raw, 'sha256'), 'hex'), uid);
  return raw;
end;
$$;
create or replace function public.share_place_with(p_location uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  hid uuid;
begin
  select household_id into hid from public.storage_locations where id = p_location and archived_at is null;
  if hid is null or not public.is_member(hid) or not public.can_use_place(p_location) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.household_members where household_id = hid and user_id = p_user and role = 'family') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.place_members (location_id, user_id, added_by) values (p_location, p_user, uid)
  on conflict do nothing;
end;
$$;
create or replace function public.stop_place_links(p_location uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  hid uuid;
begin
  perform public.require_user();
  select household_id into hid from public.storage_locations where id = p_location;
  if hid is null or not public.is_member(hid) or not public.can_use_place(p_location) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.place_invites set revoked_at = now() where location_id = p_location and used_at is null and revoked_at is null;
end;
$$;
create or replace function public.unshare_place(p_location uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  hid uuid;
begin
  perform public.require_user();
  select household_id into hid from public.storage_locations where id = p_location;
  if hid is null or not ((public.is_member(hid) and public.can_use_place(p_location)) or p_user = (select auth.uid())) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  delete from public.place_members where location_id = p_location and user_id = p_user;
end;
$$;
create or replace function public.place_link_status(p_location uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select max(i.expires_at) from public.place_invites i
  join public.storage_locations l on l.id = i.location_id
  where i.location_id = p_location and public.is_member(l.household_id) and public.can_use_place(p_location)
    and i.used_at is null and i.revoked_at is null and i.expires_at > now();
$$;
create or replace function public.rotate_location_code(p_location uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  hid uuid;
  code text;
begin
  perform public.require_user();
  select household_id into hid from public.storage_locations where id = p_location for update;
  if hid is null or not public.is_member(hid) or not public.can_use_place(p_location) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not public.is_owner(hid) then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  update public.storage_locations set link_code = public.generate_link_code()
  where id = p_location returning link_code into code;
  return code;
end;
$$;
revoke all on function public.place_hidden_from(uuid, uuid), public.photo_hidden(text), public.set_place_private(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.set_place_private(uuid, boolean), public.photo_hidden(text) to authenticated;
