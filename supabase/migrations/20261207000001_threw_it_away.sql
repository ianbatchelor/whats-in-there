-- "Threw it away": taking something out can now say it went in the bin rather than being used.
-- Nothing new is added to the tables. When the last of it goes, the thing is marked 'discarded'
-- (a status that already exists) instead of 'used_up', and the history line carries the note
-- 'thrown away'. Undo works exactly as before. Without p_thrown, remove_stock behaves as it always has.

drop function if exists public.remove_stock(uuid, numeric, int);

create or replace function public.remove_stock(p_item uuid, p_amount numeric, p_expected_version int default null, p_thrown boolean default false)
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
  if not found or not public.can_use_place(item.location_id) or item.status <> 'in_stock' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_expected_version is not null and p_expected_version <> item.version then
    raise exception 'version_conflict' using errcode = '40001';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if p_amount > item.quantity then
    raise exception 'insufficient_quantity' using errcode = '22023';
  end if;

  update public.stock_items set
    quantity = item.quantity - p_amount,
    status   = case when item.quantity - p_amount = 0 then (case when p_thrown then 'discarded' else 'used_up' end)::public.stock_status else 'in_stock'::public.stock_status end,
    version  = item.version + 1
  where id = p_item
  returning * into item;

  insert into public.stock_movements (household_id, stock_item_id, actor_user_id, action, quantity_delta, quantity_after, notes)
  values (item.household_id, item.id, uid, 'remove', -p_amount, item.quantity, case when p_thrown then 'thrown away' end);

  return item;
end;
$$;

revoke all on function public.remove_stock(uuid, numeric, int, boolean) from public, anon;
grant execute on function public.remove_stock(uuid, numeric, int, boolean) to authenticated;
