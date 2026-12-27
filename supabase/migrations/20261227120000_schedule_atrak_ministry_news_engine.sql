-- Invoke the Atrak Ministry news engine on a 15-minute scheduler tick.
-- The Edge Function itself honors the admin-configured interval_minutes setting.
-- Store these three secrets in Supabase Vault before applying:
-- atrak_news_project_url, atrak_news_publishable_key, atrak_news_cron_token.
select cron.unschedule('atrak-ministry-news-engine');

select cron.schedule(
  'atrak-ministry-news-engine',
  '*/15 * * * *',
  $atrak$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'atrak_news_project_url') || '/functions/v1/atrak-news-engine',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'atrak_news_publishable_key'),
        'x-atrak-cron-token', (select decrypted_secret from vault.decrypted_secrets where name = 'atrak_news_cron_token')
      ),
      body := jsonb_build_object('action', 'collect', 'source', 'scheduled'),
      timeout_milliseconds := 180000
    ) as request_id;
  $atrak$
);
