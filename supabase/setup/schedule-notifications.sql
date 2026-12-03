-- =============================================================================
-- Send notifications automatically (run ONCE in Supabase → SQL Editor).
--
-- Before running:
--   a. Database → Extensions: switch on  pg_cron  and  pg_net.
--   b. Edge Functions → notify-dispatch is deployed, with "Verify JWT" OFF,
--      and the secret DISPATCH_SECRET saved under Edge Functions → Secrets.
--   c. In this script, replace the two placeholders:
--        PASTE-THE-SAME-SECRET  → exactly the DISPATCH_SECRET value you saved
--        YOUR-PROJECT-REF       → the part before ".supabase.co" in your Project URL
--
-- What it does: every minute, Supabase calls notify-dispatch, which sends the
-- queued emails to officers (and WhatsApp messages, once WhatsApp is set up).
-- It also switches on the hourly overdue check and the 08:00 overdue summary.
-- Safe to run again (it updates the secret and the schedule).
-- =============================================================================

-- Keep the secret in Supabase Vault (encrypted), not in the schedule itself.
do $$
declare v uuid;
begin
  select id into v from vault.secrets where name = 'notify_dispatch_secret';
  if v is null then
    perform vault.create_secret('PASTE-THE-SAME-SECRET', 'notify_dispatch_secret');
  else
    perform vault.update_secret(v, 'PASTE-THE-SAME-SECRET');
  end if;
end $$;

select cron.schedule('ipl-notify-dispatch', '* * * * *', $job$
  select net.http_post(
    url     := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/notify-dispatch',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-dispatch-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'notify_dispatch_secret')),
    body    := '{}'::jsonb)
$job$);

select cron.schedule('ipl-overdue-scan', '7 * * * *', 'select app.scan_overdue()');
select cron.schedule('ipl-overdue-digest', '0 7 * * 1-5', 'select app.overdue_digest()');   -- 08:00 Lagos

-- Check: three scheduled jobs.
select jobname, schedule, active from cron.job where jobname like 'ipl-%' order by jobname;
