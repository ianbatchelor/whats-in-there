-- Each person's own settings, starting with how their Home is laid out: which kinds of place it
-- shows, in what order, and what they said they mainly use the app for. Only the person can see or
-- change their own row. Hiding a kind of place on Home changes nothing else: every place and thing
-- in it stays, in search, lists and for everyone else in the household.
-- Safe to run once. Adds a new table only.

create table public.user_settings (
  user_id    uuid primary key default auth.uid() references auth.users on delete cascade,
  home       jsonb not null default '{}'::jsonb
             check (jsonb_typeof(home) = 'object' and octet_length(home::text) <= 4000),
  updated_at timestamptz not null default now()
);

create trigger user_settings_touch before update on public.user_settings
  for each row execute function public.touch_updated_at();

alter table public.user_settings enable row level security;
grant select, insert, update, delete on public.user_settings to authenticated;

create policy user_settings_own on public.user_settings for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
