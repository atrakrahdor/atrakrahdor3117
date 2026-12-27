-- Grant only the trusted Supabase service role access to the private news-engine tables.
grant select, insert, update, delete on table
  public.atrak_news_inbox,
  public.atrak_news_engine_runs,
  public.atrak_news_engine_settings
to service_role;

grant select on table public.atrak_news_engine_cron_auth to service_role;

-- The public news mirror is read-only for visitors; server-side publisher can manage it.
grant select, insert, update, delete on table public.site_news to service_role;

alter table public.atrak_news_inbox enable row level security;
alter table public.atrak_news_engine_runs enable row level security;
alter table public.atrak_news_engine_settings enable row level security;
alter table public.atrak_news_engine_cron_auth enable row level security;
