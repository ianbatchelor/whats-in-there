-- Keeps the App Store demo household looking like this week.
-- The demo account (supabase/scripts/demo-account.sql) was filled in once, with dates worked out from
-- that day, so it aged: food went past its date and the newest activity was weeks old. Once a night
-- (supabase/scripts/demo-refresh-cron.sql) every date in each demo household slides forward by the
-- days since the last run, so the cheddar is always "6 days to go" and the latest activity "yesterday".
-- Only households listed in demo_households are touched; nobody can list one but the database owner.

create table public.demo_households (
  household_id uuid primary key references public.households (id) on delete cascade,
  last_slid date not null default current_date
);
alter table public.demo_households enable row level security;
revoke all on public.demo_households from public, anon, authenticated;

-- A date that has happened (frozen on, lent on, started reading) moves forward but never past today.
create function public.slide_past_date(d date, days int)
returns date
language sql
stable
set search_path = ''
as $$
  select case when d is null then null else least(d + days, current_date) end;
$$;

create function public.slide_demo_dates()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  days int;
  iv interval;
  people uuid[];
  clubs uuid[];
  slid int := 0;
begin
  -- Some tables keep their own timestamps on update; let these updates through for this transaction only.
  alter table public.shopping_items disable trigger shopping_items_stamp;
  alter table public.lists disable trigger lists_stamp;
  alter table public.list_entries disable trigger list_entries_stamp;

  for r in select * from public.demo_households order by household_id for update loop
    days := current_date - r.last_slid;
    continue when days <= 0;
    iv := make_interval(days => days);
    select coalesce(array_agg(user_id), '{}') into people from public.household_members where household_id = r.household_id;
    select coalesce(array_agg(id), '{}') into clubs from public.book_clubs where organiser = any (people);

    update public.stock_items set
      use_by_date      = use_by_date + days,
      best_before_date = best_before_date + days,
      frozen_at        = public.slide_past_date(frozen_at, days),
      lent_on          = public.slide_past_date(lent_on, days),
      added_at         = least(added_at + iv, now()),
      details = details
        || case when details ? 'started_on'
             then jsonb_build_object('started_on', to_char(public.slide_past_date((details->>'started_on')::date, days), 'YYYY-MM-DD'))
             else '{}'::jsonb end
        || case when details ? 'finished_on'
             then jsonb_build_object('finished_on', to_char(public.slide_past_date((details->>'finished_on')::date, days), 'YYYY-MM-DD'))
             else '{}'::jsonb end
    where household_id = r.household_id;

    update public.stock_movements set created_at = least(created_at + iv, now()) where household_id = r.household_id;
    update public.storage_locations set created_at = least(created_at + iv, now()) where household_id = r.household_id;
    update public.shopping_items set added_at = least(added_at + iv, now()), bought_at = least(bought_at + iv, now())
      where household_id = r.household_id;
    update public.wish_lists set created_at = least(created_at + iv, now()) where household_id = r.household_id;
    update public.wish_ideas set added_at = least(added_at + iv, now()) where household_id = r.household_id;
    update public.wish_claims set claimed_at = least(claimed_at + iv, now()) where household_id = r.household_id;
    update public.wine_notes set noted_at = least(noted_at + iv, now()) where household_id = r.household_id;
    update public.lists set created_at = least(created_at + iv, now())
      where household_id = r.household_id or owner = any (people);
    update public.list_entries set added_at = least(added_at + iv, now()), done_at = least(done_at + iv, now())
      where list_id in (select id from public.lists where household_id = r.household_id or owner = any (people));

    update public.book_clubs set created_at = least(created_at + iv, now()) where id = any (clubs);
    update public.book_club_members set joined_at = least(joined_at + iv, now()) where club_id = any (clubs);
    update public.book_club_books set shared_at = least(shared_at + iv, now()) where club_id = any (clubs);
    update public.loan_requests set
      created_at    = least(created_at + iv, now()),
      answered_at   = least(answered_at + iv, now()),
      returned_at   = least(returned_at + iv, now()),
      reminded_at   = least(reminded_at + iv, now()),
      given_back_at = least(given_back_at + iv, now())
    where club_id = any (clubs);

    update public.demo_households set last_slid = current_date where household_id = r.household_id;
    slid := slid + 1;
  end loop;

  alter table public.shopping_items enable trigger shopping_items_stamp;
  alter table public.lists enable trigger lists_stamp;
  alter table public.list_entries enable trigger list_entries_stamp;
  return slid;
end;
$$;

revoke all on function public.slide_demo_dates() from public, anon, authenticated;
revoke all on function public.slide_past_date(date, int) from public, anon, authenticated;
