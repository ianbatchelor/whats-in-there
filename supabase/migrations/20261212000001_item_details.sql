-- Details that only some kinds of thing have (a book's ISBN, reading status and rating), kept
-- together in one checked "details" column rather than a new column for each, so later kinds of
-- thing can add details without another table change.
-- Safe to run once. Adds new things only; nothing existing changes, and every existing row gets {}.

-- 1. What a details value may hold. Unknown keys are refused, so mistakes don't pile up unseen.
create function public.valid_item_details(d jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(d) = 'object'
     and octet_length(d::text) <= 4000
     and not exists (
       select 1 from jsonb_object_keys(d) k
       where k not in ('isbn', 'cover_id', 'reading', 'rating', 'read_again', 'review', 'started_on', 'finished_on')
     )
     and (not d ? 'isbn'        or coalesce((d->>'isbn') ~ '^([0-9]{9}[0-9X]|97[89][0-9]{10})$', false))
     and (not d ? 'cover_id'    or (jsonb_typeof(d->'cover_id') = 'number' and coalesce((d->>'cover_id') ~ '^[1-9][0-9]{0,11}$', false)))
     and (not d ? 'reading'     or coalesce(d->>'reading' in ('unread', 'reading', 'finished'), false))
     and (not d ? 'rating'      or coalesce(d->>'rating' in ('1', '2', '3', '4', '5'), false))
     and (not d ? 'read_again'  or coalesce(d->>'read_again' in ('yes', 'no', 'undecided'), false))
     and (not d ? 'review'      or (jsonb_typeof(d->'review') = 'string' and char_length(d->>'review') between 1 and 2000))
     and (not d ? 'started_on'  or coalesce((d->>'started_on') ~ '^\d{4}-\d{2}-\d{2}$', false))
     and (not d ? 'finished_on' or coalesce((d->>'finished_on') ~ '^\d{4}-\d{2}-\d{2}$', false))
     and (not (d ? 'started_on' and d ? 'finished_on') or d->>'started_on' <= d->>'finished_on');
$$;

alter table public.stock_items
  add column details jsonb not null default '{}'::jsonb,
  add constraint stock_items_details_valid check (public.valid_item_details(details));

-- 2. Replaces a thing's details. Empty values are dropped, so clearing a field removes it.
create function public.set_item_details(p_item uuid, p_details jsonb, p_expected_version int default null)
returns public.stock_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  item public.stock_items%rowtype;
  cleaned jsonb;
begin
  select * into item from public.stock_items where id = p_item for update;
  if not found or not public.can_use_place(item.location_id) or item.status <> 'in_stock' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_expected_version is not null and p_expected_version <> item.version then
    raise exception 'version_conflict' using errcode = '40001';
  end if;

  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into cleaned
  from jsonb_each(coalesce(p_details, '{}'::jsonb))
  where value <> 'null'::jsonb and value <> '""'::jsonb;

  update public.stock_items set details = cleaned, version = item.version + 1
  where id = p_item
  returning * into item;

  return item;
end;
$$;

revoke all on function public.set_item_details(uuid, jsonb, int) from public, anon;
grant execute on function public.set_item_details(uuid, jsonb, int) to authenticated;

-- 3. When something was lent, for loans that started before they were written down.
create function public.set_lent_on(p_item uuid, p_on date, p_expected_version int default null)
returns public.stock_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  item public.stock_items%rowtype;
begin
  select * into item from public.stock_items where id = p_item for update;
  if not found or not public.can_use_place(item.location_id) or item.status <> 'in_stock' or item.lent_to is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_expected_version is not null and p_expected_version <> item.version then
    raise exception 'version_conflict' using errcode = '40001';
  end if;
  if p_on is null or p_on > current_date or p_on < date '1950-01-01' then
    raise exception 'invalid_date' using errcode = '22023';
  end if;

  update public.stock_items set lent_on = p_on, version = item.version + 1
  where id = p_item
  returning * into item;

  return item;
end;
$$;

revoke all on function public.set_lent_on(uuid, date, int) from public, anon;
grant execute on function public.set_lent_on(uuid, date, int) to authenticated;
