-- Phone reminders for things lent out a long time: "Carol has had your Drill for 2 months".
--
-- Whoever lent it (the person who pressed Lend, or said yes to a Book Club loan) gets a 9 am nudge
-- once it has been away for a while, then once a month until it's back. Everyone chooses how long
-- "a while" is on the Notifications page: 1, 2, 3 or 6 months, or never. It starts at 2 months.
-- Several things due the same morning come as one message, and at most one of these a day.

alter table public.notify_prefs
  add column lent_after_months smallint not null default 2 check (lent_after_months in (0, 1, 2, 3, 6));
grant insert (lent_after_months), update (lent_after_months) on public.notify_prefs to authenticated;

-- Which reminders have gone, so each thing nudges at most once a month.
create table public.lent_reminders_sent (
  user_id uuid not null references auth.users on delete cascade,
  item_id uuid not null references public.stock_items on delete cascade,
  day     date not null,
  primary key (user_id, item_id, day)
);
create index lent_reminders_sent_user_day_idx on public.lent_reminders_sent (user_id, day);
alter table public.lent_reminders_sent enable row level security;
revoke all on public.lent_reminders_sent from anon, authenticated;
grant select, insert, delete on public.lent_reminders_sent to service_role;

-- What's ready to send: one row per lender, from 9 am in their own time, outside quiet hours, with
-- the things that have been away longer than they chose and haven't nudged in the last month.
-- p_now is only there so the tests can pick the time.
create function public.lent_reminders_due(p_now timestamptz default now())
returns table (
  recipient uuid,
  day       date,
  item_ids  uuid[],
  items     jsonb,
  total     int,
  devices   jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Only the last month matters.
  delete from public.lent_reminders_sent where lent_reminders_sent.day < (p_now at time zone 'UTC')::date - 40;

  return query
  with lent as (
    select s.id, s.product_name, s.lent_to, s.lent_on, coalesce(pl.parent_id, pl.id) as top,
           (select m.actor_user_id from public.stock_movements m
             where m.stock_item_id = s.id and m.action = 'lend'
             order by m.created_at desc, m.id desc limit 1) as lender
    from public.stock_items s
    join public.storage_locations pl on pl.id = s.location_id
    where s.status = 'in_stock' and s.lent_to is not null and s.lent_on is not null
  ),
  due as (
    select l.*, (p_now at time zone coalesce(np.time_zone, 'Europe/London'))::date as today
    from lent l
    left join public.notify_prefs np on np.user_id = l.lender
    where l.lender is not null
      and coalesce(np.lent_after_months, 2) > 0
      and not coalesce(np.paused, false)
      and exists (select 1 from public.push_devices d where d.user_id = l.lender)
      and extract(hour from p_now at time zone coalesce(np.time_zone, 'Europe/London')) >= 9
      and not public.in_quiet_hours(p_now, coalesce(np.quiet_from, 22), coalesce(np.quiet_to, 8), coalesce(np.time_zone, 'Europe/London'))
      and l.lent_on <= ((p_now at time zone coalesce(np.time_zone, 'Europe/London'))::date - make_interval(months => coalesce(np.lent_after_months, 2)))::date
      -- Still someone who can see it (not someone who has since left the household).
      and exists (select 1 from public.place_users(l.top) u where u.user_id = l.lender)
  ),
  fresh as (
    select d.* from due d
    where not exists (select 1 from public.lent_reminders_sent r
                      where r.user_id = d.lender and r.item_id = d.id
                        and r.day >= d.lent_on and r.day > (d.today - interval '1 month')::date)
      and not exists (select 1 from public.lent_reminders_sent r where r.user_id = d.lender and r.day = d.today)
  )
  select f.lender, min(f.today),
         array_agg(f.id order by f.lent_on, f.product_name),
         (jsonb_agg(jsonb_build_object('name', f.product_name, 'to', f.lent_to, 'on', f.lent_on) order by f.lent_on, f.product_name)),
         count(*)::int,
         (select coalesce(jsonb_agg(jsonb_build_object('token', d.token, 'env', d.apns_env)), '[]'::jsonb)
            from public.push_devices d where d.user_id = f.lender)
  from fresh f
  group by f.lender;
end;
$$;

revoke all on function public.lent_reminders_due(timestamptz) from public, anon, authenticated;
grant execute on function public.lent_reminders_due(timestamptz) to service_role;
