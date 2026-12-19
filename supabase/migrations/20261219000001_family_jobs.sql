-- Family jobs: a job on a list can come round every season or every month, and someone can say
-- "I'll do it". Both live on the list's own entries, so whoever can see the list (everyone at home,
-- family with homes of their own, a group) sees them too. Nothing about who can see a list changes.
--   repeat      null (just once), 'spring' / 'summer' / 'autumn' / 'winter', or 'm1'..'m12' (a month).
--               A repeating job that was ticked off comes back by itself when its time comes round:
--               the app compares when it was done with when this time round started.
--   claimed_by  who said they'll do it. Only ever the signed-in person, or nobody.

alter table public.list_entries
  add column if not exists repeat text
    constraint list_entries_repeat_word check (repeat is null or repeat ~ '^(spring|summer|autumn|winter|m([1-9]|1[0-2]))$'),
  add column if not exists claimed_by uuid references auth.users on delete set null;

grant insert (repeat) on public.list_entries to authenticated;
grant update (repeat, claimed_by) on public.list_entries to authenticated;

-- As before, plus: ticking a repeating job off again (it came back) records the new time and person,
-- a claim can only be yours or nobody's, and a job that's done is nobody's any more.
create or replace function public.stamp_list_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.added_by := auth.uid();
    new.added_at := now();
    new.claimed_by := null;
  else
    new.list_id := old.list_id;
    new.added_by := old.added_by;
    new.added_at := old.added_at;
    if new.claimed_by is distinct from old.claimed_by and new.claimed_by is distinct from auth.uid() and new.claimed_by is not null then
      raise exception 'You can only say you''ll do a job yourself' using errcode = '42501';
    end if;
  end if;
  if new.done_at is null then
    new.done_by := null;
  elsif tg_op = 'INSERT' or old.done_at is null or (new.repeat is not null and new.done_at > old.done_at) then
    new.done_at := now();
    new.done_by := auth.uid();
    new.claimed_by := null;
  else
    new.done_at := old.done_at;
    new.done_by := old.done_by;
  end if;
  return new;
end;
$$;

-- "Pick people": the owner of a group list ticks exactly who at home or in the family sees it (Michele
-- picks Ian, Molly and Daisy, not Carol). They're simply in, with no link or "Join?" to answer, because
-- they already share a home or a family with the owner. Anyone who joined by link stays. Returns how
-- many people from home and family are on it now.
create function public.set_list_people(p_list uuid, p_users uuid[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  n int;
  known uuid[];
begin
  if not exists (select 1 from public.lists l where l.id = p_list and l.owner = uid and l.visibility = 'group') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if cardinality(coalesce(p_users, '{}')) > 50 then
    raise exception 'too_many_invites' using errcode = 'P0001';
  end if;
  -- Everyone who shares a home or a family with the owner.
  select coalesce(array_agg(distinct o.user_id), '{}') into known
  from public.household_members m join public.household_members o on o.household_id = m.household_id
  where m.user_id = uid and o.user_id <> uid;
  delete from public.list_members lm
  where lm.list_id = p_list and lm.user_id = any (known) and not (lm.user_id = any (coalesce(p_users, '{}')));
  insert into public.list_members (list_id, user_id)
    select p_list, k from unnest(known) k where k = any (coalesce(p_users, '{}'))
  on conflict do nothing;
  select count(*) into n from public.list_members lm where lm.list_id = p_list and lm.user_id = any (known);
  return n;
end;
$$;
revoke all on function public.set_list_people(uuid, uuid[]) from public, anon;
grant execute on function public.set_list_people(uuid, uuid[]) to authenticated;
