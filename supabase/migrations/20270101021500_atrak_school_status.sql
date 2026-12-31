-- Public school-open/closed status for Atrak.
-- Students can read the single status row; only authenticated members of public.admins can update it.

create table if not exists public.atrak_school_status (
  id text primary key check (id = 'main'),
  status text not null default 'unknown'
    check (status = any (array['unknown'::text, 'open'::text, 'closed'::text])),
  updated_at timestamptz not null default pg_catalog.now()
);

alter table public.atrak_school_status enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.atrak_school_status to anon, authenticated;
grant update on public.atrak_school_status to authenticated;

drop policy if exists atrak_school_status_public_read on public.atrak_school_status;
create policy atrak_school_status_public_read
  on public.atrak_school_status
  for select
  to anon, authenticated
  using (id = 'main');

drop policy if exists atrak_school_status_admin_update on public.atrak_school_status;
create policy atrak_school_status_admin_update
  on public.atrak_school_status
  for update
  to authenticated
  using (
    id = 'main'
    and exists (
      select 1 from public.admins a
      where a.user_id = (select auth.uid())
    )
  )
  with check (
    id = 'main'
    and exists (
      select 1 from public.admins a
      where a.user_id = (select auth.uid())
    )
  );

create or replace function public.atrak_school_status_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists atrak_school_status_touch_updated_at on public.atrak_school_status;
create trigger atrak_school_status_touch_updated_at
  before update on public.atrak_school_status
  for each row execute function public.atrak_school_status_set_updated_at();

insert into public.atrak_school_status (id, status)
values ('main', 'unknown')
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'atrak_school_status'
  ) then
    alter publication supabase_realtime add table public.atrak_school_status;
  end if;
end;
$$;
