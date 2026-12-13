-- Keep RaceDeck's four scheduled workers running every 15 minutes without
-- relying on Vercel Cron, which is daily-only on the Hobby plan.
-- Store these values in Supabase Vault before the job's first run:
--   racedeck_app_url   = https://racedeck-ph.vercel.app
--   racedeck_cron_secret = same value as Vercel's CRON_SECRET environment variable
-- The secret is read at execution time and is never stored in migration history.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'racedeck-scheduled-jobs',
  '*/15 * * * *',
  $cron$
    with settings as (
      select
        max(decrypted_secret) filter (where name = 'racedeck_app_url') as app_url,
        max(decrypted_secret) filter (where name = 'racedeck_cron_secret') as cron_secret
      from vault.decrypted_secrets
      where name in ('racedeck_app_url', 'racedeck_cron_secret')
    )
    select case
      when app_url is not null and cron_secret is not null then net.http_post(
        url := rtrim(app_url, '/') || '/api/cron/run',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || cron_secret
        ),
        body := jsonb_build_object(
          'source', 'supabase-cron',
          'scheduled_at', now()
        ),
        timeout_milliseconds := 55000
      )
      else null
    end
    from settings;
  $cron$
);
