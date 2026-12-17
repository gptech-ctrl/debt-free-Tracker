-- Phase 11: reminders (§13.1).
-- send-reminders runs every 30 minutes from pg_cron through pg_net. It reads two Vault secrets:
--   project_url  e.g. https://<ref>.supabase.co
--   cron_secret  the same value as the function's CRON_SECRET
-- Create them once in the SQL editor:
--   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
--   select vault.create_secret('<random string>', 'cron_secret');
-- Skipped where pg_cron / pg_net aren't installed (local tests).

grant select, insert on public.notifications_log to service_role;
grant usage, select on sequence public.notifications_log_id_seq to service_role;
grant select, delete on public.push_subscriptions to service_role;

do $outer$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule('send-reminders')
      where exists (select 1 from cron.job where jobname = 'send-reminders');
    perform cron.schedule(
      'send-reminders',
      '*/30 * * * *',
      $job$
        select net.http_post(
          url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
                 || '/functions/v1/send-reminders',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
          body := '{}'::jsonb
        );
      $job$
    );
  end if;
end
$outer$;
