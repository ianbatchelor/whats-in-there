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
