-- Paste-once bundle for PR #97: the security tidy-up migration, then the weekly trial clean-up schedule.

-- Security tidy-up from the December 2026 review.
--
-- 1. Emailing a present-list invitation now needs a real account. Someone only trying the app could
--    otherwise send up to 20 emails a day from hello@seewhatsinhere.com to any address, and fresh
--    trial accounts are free to make. Spam would hurt the domain that also delivers sign-in codes.
--    Trial users see "Add your email first..." (account_needed), as book clubs already do.
--
-- 2. Two trigger helpers could be called directly from the app. They do nothing useful that way,
--    but nobody needs to call them, so the grant goes.
--
-- 3. stale_trial_users(): the trial accounts that have not been used for a while, for the weekly
--    clean-up run by the delete-account function (supabase/scripts/trial-cleanup-cron.sql). Only the
--    server can call it.

-- ---------- 1. Invitations by email need an account ----------

create or replace function public.invite_to_wish_list(p_list uuid, p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_account();
  addr text := lower(btrim(coalesce(p_email, '')));
  l public.wish_lists;
  raw text;
begin
  if not public.can_share_present_list(p_list) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if addr !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(addr) > 254 then
    raise exception 'bad_email' using errcode = '22023';
  end if;
  select * into l from public.wish_lists where id = p_list;
  -- Michele can't be let into her own list: she'd see what's being got.
  if l.for_user is not null and exists (select 1 from auth.users u where u.id = l.for_user and lower(u.email) = addr) then
    raise exception 'own_list' using errcode = 'P0001';
  end if;
  if (select count(*) from public.wish_list_invites where created_by = uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too_many_invites' using errcode = 'P0001';
  end if;
  -- A fresh invitation replaces any still waiting for the same person.
  update public.wish_list_invites set revoked_at = now()
  where list_id = p_list and email = addr and used_at is null and revoked_at is null;
  raw := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  insert into public.wish_list_invites (list_id, email, token_hash, created_by)
    values (p_list, addr, encode(extensions.digest(raw, 'sha256'), 'hex'), uid);
  return raw;
end;
$$;

-- ---------- 2. Trigger helpers aren't for calling ----------

revoke execute on function public.check_location_parent() from public, anon, authenticated;
revoke execute on function public.release_child_locations() from public, anon, authenticated;

-- ---------- 3. Trial accounts nobody has used for a while ----------

-- A trial account counts as unused when it was made more than p_days ago and none of its sessions
-- has been active since then. Sessions refresh every hour the app is open, so someone still trying
-- the app every so often is never picked.
create or replace function public.stale_trial_users(p_days integer default 60, p_limit integer default 50)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from auth.users u
  where u.is_anonymous
    and u.created_at < now() - make_interval(days => greatest(p_days, 30))
    and coalesce(u.last_sign_in_at, u.created_at) < now() - make_interval(days => greatest(p_days, 30))
    and not exists (
      select 1 from auth.sessions s
      where s.user_id = u.id
        and coalesce(s.refreshed_at, s.updated_at, s.created_at) > now() - make_interval(days => greatest(p_days, 30)))
  order by u.created_at
  limit least(greatest(p_limit, 1), 200);
$$;

revoke execute on function public.stale_trial_users(integer, integer) from public, anon, authenticated;
grant execute on function public.stale_trial_users(integer, integer) to service_role;

-- Once a week (Sunday 04:00 UTC), deletes trial accounts nobody has used for 60 days, with their
-- households and photos, through the delete-account function.
-- Run once, after the 20261221000002_security_tidy migration and after deploying delete-account.
-- It reuses the notifications cron secret and works out the function's address from notify_url,
-- so there is nothing to fill in.

select cron.schedule('clean-up-trial-accounts', '0 4 * * 0', $cron$
  select net.http_post(
    url := replace((select decrypted_secret from vault.decrypted_secrets where name = 'notify_url'),
                   '/send-notifications', '/delete-account'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'notify_cron_secret')),
    body := '{"cleanupTrials": true}'::jsonb,
    timeout_milliseconds := 60000);
$cron$);
