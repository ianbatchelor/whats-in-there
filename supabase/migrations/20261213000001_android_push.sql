-- Android phones can have notifications too.
--
-- An iPhone's address from Apple is 64 hex characters, which we keep in lower case. An Android
-- phone's address comes from Google (Firebase Cloud Messaging): longer, with capitals, colons,
-- dashes and underscores, and it must be kept exactly as given. send-notifications tells the two
-- apart by their shape, so the queue functions don't change.

alter table public.push_devices drop constraint if exists push_devices_token_check;
alter table public.push_devices drop constraint if exists push_devices_platform_check;
alter table public.push_devices add constraint push_devices_platform_check check (platform in ('ios', 'android'));
alter table public.push_devices add constraint push_devices_token_check check (
  (platform = 'ios' and token ~ '^[0-9a-f]{64,200}$')
  or (platform = 'android' and token ~ '^[A-Za-z0-9_:-]{20,}$' and length(token) <= 4096 and token !~ '^[0-9a-f]{64,200}$')
);

-- The iPhone app calls this with the token only, so p_platform defaults to 'ios'.
drop function public.register_push_device(text);
create function public.register_push_device(p_token text, p_platform text default 'ios')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := case when p_platform = 'ios' then lower(p_token) else p_token end;
begin
  perform public.require_user();
  insert into public.push_devices (token, user_id, platform) values (v_token, auth.uid(), p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

-- Signing out: stop sending to this phone. Google's tokens keep their capitals.
create or replace function public.forget_push_device(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_devices where token in (p_token, lower(p_token)) and user_id = (select auth.uid());
$$;

revoke all on function public.register_push_device(text, text), public.forget_push_device(text) from public, anon, authenticated;
grant execute on function public.register_push_device(text, text), public.forget_push_device(text) to authenticated;
