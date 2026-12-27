-- Reliability and scheduling support for the Atrak Ministry news engine.
-- Public browser roles must never read the scheduler token hash.
alter table public.atrak_news_inbox
  add column if not exists ai_attempts smallint not null default 0,
  add column if not exists last_ai_attempt_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'atrak_news_inbox_ai_attempts_range'
      and conrelid = 'public.atrak_news_inbox'::regclass
  ) then
    alter table public.atrak_news_inbox
      add constraint atrak_news_inbox_ai_attempts_range
      check (ai_attempts between 0 and 10);
  end if;
end $$;

create index if not exists atrak_news_inbox_retry_idx
  on public.atrak_news_inbox (status, last_ai_attempt_at)
  where status in ('needs_ai', 'error');

create index if not exists atrak_news_runs_schedule_idx
  on public.atrak_news_engine_runs (trigger_type, started_at desc);

create table if not exists public.atrak_news_engine_cron_auth (
  id smallint primary key default 1 check (id = 1),
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  updated_at timestamptz not null default now()
);

alter table public.atrak_news_engine_cron_auth enable row level security;
revoke all on table public.atrak_news_engine_cron_auth from public, anon, authenticated;
grant select on table public.atrak_news_engine_cron_auth to service_role;
