
create table if not exists private.external_student_payment_plans (
  plan_code text primary key,
  title text not null,
  amount_irr bigint,
  currency_code text not null default 'IRR',
  duration_days integer,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint external_student_payment_plans_code_check check (plan_code ~ '^[a-z0-9_-]{2,40}$'),
  constraint external_student_payment_plans_amount_check check (amount_irr is null or amount_irr > 0),
  constraint external_student_payment_plans_currency_check check (currency_code = 'IRR'),
  constraint external_student_payment_plans_duration_check check (duration_days is null or duration_days > 0)
);

insert into private.external_student_payment_plans
  (plan_code, title, amount_irr, currency_code, duration_days, is_active)
values
  ('lifetime', 'اشتراک مادام‌العمر دانش‌آموز آزاد', null, 'IRR', null, false)
on conflict (plan_code) do nothing;

alter table private.external_student_payment_orders
  add column if not exists currency_code text not null default 'IRR',
  add column if not exists idempotency_key uuid,
  add column if not exists checkout_url text,
  add column if not exists expires_at timestamptz,
  add column if not exists failure_code text,
  add column if not exists failure_message text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'external_student_payment_orders_currency_check'
      and conrelid = 'private.external_student_payment_orders'::regclass
  ) then
    alter table private.external_student_payment_orders
      add constraint external_student_payment_orders_currency_check check (currency_code = 'IRR');
  end if;
end
$$;

create unique index if not exists external_student_payment_order_idempotency_uidx
  on private.external_student_payment_orders (user_id, idempotency_key)
  where idempotency_key is not null;

create unique index if not exists external_student_payment_provider_authority_uidx
  on private.external_student_payment_orders (provider, provider_authority)
  where provider_authority is not null;

create unique index if not exists external_student_payment_one_open_order_uidx
  on private.external_student_payment_orders (user_id, plan_code)
  where status in ('created', 'pending');

create index if not exists external_student_payment_order_expiry_idx
  on private.external_student_payment_orders (status, expires_at)
  where status in ('created', 'pending');

create table if not exists private.external_student_payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  event_type text,
  order_id uuid references private.external_student_payment_orders(id) on delete set null,
  payload_sha256 text not null,
  status text not null default 'received',
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error_code text,
  constraint external_student_payment_webhook_provider_check check (char_length(provider) between 2 and 40),
  constraint external_student_payment_webhook_event_id_check check (char_length(event_id) between 1 and 180),
  constraint external_student_payment_webhook_hash_check check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  constraint external_student_payment_webhook_status_check check (status in ('received','processed','ignored','failed'))
);

create unique index if not exists external_student_payment_webhook_event_uidx
  on private.external_student_payment_webhook_events(provider, event_id);

create table if not exists private.external_student_payment_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references private.external_student_payment_orders(id) on delete set null,
  provider text,
  action text not null,
  outcome text not null,
  http_status smallint,
  error_code text,
  created_at timestamptz not null default now(),
  constraint external_student_payment_attempt_action_check check (char_length(action) between 2 and 60),
  constraint external_student_payment_attempt_outcome_check check (outcome in ('started','succeeded','failed','duplicate','rejected'))
);

create index if not exists external_student_payment_attempts_order_idx
  on private.external_student_payment_attempts(order_id, created_at desc);

alter table private.external_student_payment_plans enable row level security;
alter table private.external_student_payment_webhook_events enable row level security;
alter table private.external_student_payment_attempts enable row level security;

revoke all on private.external_student_payment_plans from public, anon, authenticated;
revoke all on private.external_student_payment_webhook_events from public, anon, authenticated;
revoke all on private.external_student_payment_attempts from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update, delete on private.external_student_payment_plans to service_role;
grant select, insert, update, delete on private.external_student_payment_webhook_events to service_role;
grant select, insert, update, delete on private.external_student_payment_attempts to service_role;
grant select, insert, update, delete on private.external_student_payment_orders to service_role;

create or replace function public.atrak_create_external_payment_order(
  p_user_id uuid,
  p_plan_code text,
  p_provider text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_plan private.external_student_payment_plans%rowtype;
  v_profile public.external_student_profiles%rowtype;
  v_membership public.external_student_memberships%rowtype;
  v_order private.external_student_payment_orders%rowtype;
  v_count integer;
begin
  if p_user_id is null or p_idempotency_key is null then
    raise exception 'invalid_payment_request' using errcode = '22023';
  end if;
  if p_plan_code is null or p_plan_code !~ '^[a-z0-9_-]{2,40}$' then
    raise exception 'invalid_payment_plan' using errcode = '22023';
  end if;
  if p_provider is null or char_length(p_provider) not between 2 and 40 then
    raise exception 'invalid_payment_provider' using errcode = '22023';
  end if;

  select * into v_plan
  from private.external_student_payment_plans
  where plan_code = p_plan_code
  for share;

  if not found or not v_plan.is_active or v_plan.amount_irr is null or v_plan.amount_irr <= 0 then
    raise exception 'payment_plan_not_configured' using errcode = '55000';
  end if;

  select * into v_profile
  from public.external_student_profiles
  where user_id = p_user_id
  for share;

  if not found
     or char_length(btrim(coalesce(v_profile.full_name, ''))) not between 3 and 80
     or v_profile.grade not between 7 and 12
     or v_profile.profile_completion_version < 2
     or v_profile.guardian_consent_at is null
     or v_profile.guardian_consent_version <> '2026-12-v1'
     or (v_profile.grade <= 9 and v_profile.field_of_study <> 'عمومی')
     or (v_profile.grade >= 10 and v_profile.field_of_study = 'عمومی') then
    raise exception 'student_profile_incomplete' using errcode = '55000';
  end if;

  select * into v_membership
  from public.external_student_memberships
  where user_id = p_user_id
  for update;

  if found and v_membership.status = 'active'
     and (v_membership.expires_at is null or v_membership.expires_at > now()) then
    raise exception 'membership_already_active' using errcode = '55000';
  end if;

  update private.external_student_payment_orders
  set status = 'failed',
      failure_code = 'checkout_expired',
      failure_message = 'Checkout session expired before payment.',
      updated_at = now()
  where user_id = p_user_id
    and plan_code = p_plan_code
    and status in ('created','pending')
    and expires_at is not null
    and expires_at <= now();

  select * into v_order
  from private.external_student_payment_orders
  where user_id = p_user_id
    and idempotency_key = p_idempotency_key
  limit 1;

  if found then
    return jsonb_build_object(
      'order_id', v_order.id,
      'amount_irr', v_order.amount_irr,
      'currency_code', v_order.currency_code,
      'status', v_order.status,
      'checkout_url', v_order.checkout_url,
      'expires_at', v_order.expires_at,
      'reused', true
    );
  end if;

  select count(*) into v_count
  from private.external_student_payment_orders
  where user_id = p_user_id
    and created_at > now() - interval '1 hour';

  if v_count >= 8 then
    raise exception 'payment_rate_limit' using errcode = '54000';
  end if;

  select * into v_order
  from private.external_student_payment_orders
  where user_id = p_user_id
    and plan_code = p_plan_code
    and status in ('created','pending')
    and (expires_at is null or expires_at > now())
  order by created_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'order_id', v_order.id,
      'amount_irr', v_order.amount_irr,
      'currency_code', v_order.currency_code,
      'status', v_order.status,
      'checkout_url', v_order.checkout_url,
      'expires_at', v_order.expires_at,
      'reused', true
    );
  end if;

  insert into private.external_student_payment_orders (
    user_id, plan_code, grade, field_of_study, provider, amount_irr,
    currency_code, status, idempotency_key, expires_at,
    request_payload, verification_payload, created_at, updated_at
  ) values (
    p_user_id, p_plan_code, v_profile.grade, v_profile.field_of_study,
    lower(p_provider), v_plan.amount_irr, v_plan.currency_code, 'created',
    p_idempotency_key, now() + interval '20 minutes',
    jsonb_build_object('source','external-student-dashboard','schema_version',1),
    '{}'::jsonb, now(), now()
  )
  returning * into v_order;

  return jsonb_build_object(
    'order_id', v_order.id,
    'amount_irr', v_order.amount_irr,
    'currency_code', v_order.currency_code,
    'status', v_order.status,
    'checkout_url', v_order.checkout_url,
    'expires_at', v_order.expires_at,
    'reused', false
  );
end;
$$;

create or replace function public.atrak_set_external_payment_checkout(
  p_order_id uuid,
  p_user_id uuid,
  p_provider text,
  p_provider_authority text,
  p_checkout_url text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_order private.external_student_payment_orders%rowtype;
begin
  if p_order_id is null or p_user_id is null
     or p_provider_authority is null
     or char_length(p_provider_authority) not between 1 and 180
     or p_checkout_url is null
     or p_checkout_url !~ '^https://[^[:space:]]+$' then
    raise exception 'invalid_checkout_response' using errcode = '22023';
  end if;

  update private.external_student_payment_orders
  set provider_authority = p_provider_authority,
      checkout_url = p_checkout_url,
      status = 'pending',
      updated_at = now()
  where id = p_order_id
    and user_id = p_user_id
    and provider = lower(p_provider)
    and status = 'created'
    and (expires_at is null or expires_at > now())
  returning * into v_order;

  if not found then
    select * into v_order
    from private.external_student_payment_orders
    where id = p_order_id
      and user_id = p_user_id
      and provider = lower(p_provider);

    if found and v_order.status = 'pending'
       and v_order.provider_authority = p_provider_authority
       and v_order.checkout_url = p_checkout_url then
      return jsonb_build_object('order_id',v_order.id,'status',v_order.status,'checkout_url',v_order.checkout_url);
    end if;
    raise exception 'payment_order_not_open' using errcode = '55000';
  end if;

  return jsonb_build_object('order_id',v_order.id,'status',v_order.status,'checkout_url',v_order.checkout_url);
end;
$$;

create or replace function public.atrak_mark_external_payment_failed(
  p_order_id uuid,
  p_provider text,
  p_error_code text,
  p_http_status smallint default null
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_rows integer;
begin
  update private.external_student_payment_orders
  set status = 'failed',
      failure_code = left(coalesce(p_error_code,'provider_error'),80),
      failure_message = 'Payment provider operation did not complete.',
      updated_at = now()
  where id = p_order_id
    and provider = lower(p_provider)
    and status in ('created','pending');

  get diagnostics v_rows = row_count;

  insert into private.external_student_payment_attempts(order_id,provider,action,outcome,http_status,error_code)
  values (p_order_id,lower(p_provider),'checkout_create','failed',p_http_status,left(coalesce(p_error_code,'provider_error'),80));

  return v_rows > 0;
end;
$$;

create or replace function public.atrak_get_external_payment_order(
  p_order_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_order private.external_student_payment_orders%rowtype;
begin
  select * into v_order
  from private.external_student_payment_orders
  where id = p_order_id and user_id = p_user_id;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'order_id',v_order.id,
    'plan_code',v_order.plan_code,
    'status',v_order.status,
    'amount_irr',v_order.amount_irr,
    'currency_code',v_order.currency_code,
    'checkout_url',v_order.checkout_url,
    'expires_at',v_order.expires_at,
    'created_at',v_order.created_at,
    'verified_at',v_order.verified_at
  );
end;
$$;

create or replace function public.atrak_finalize_external_payment_order(
  p_order_id uuid,
  p_provider text,
  p_provider_reference text,
  p_verified_amount_irr bigint,
  p_verification_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_order private.external_student_payment_orders%rowtype;
  v_plan private.external_student_payment_plans%rowtype;
  v_membership public.external_student_memberships%rowtype;
  v_now timestamptz := now();
begin
  if p_order_id is null
     or p_provider is null
     or p_provider_reference is null
     or char_length(p_provider_reference) not between 1 and 180
     or p_verified_amount_irr is null
     or p_verified_amount_irr <= 0 then
    raise exception 'invalid_payment_verification' using errcode = '22023';
  end if;

  select * into v_order
  from private.external_student_payment_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'payment_order_not_found' using errcode = 'P0002';
  end if;

  if v_order.status = 'verified' then
    if v_order.provider = lower(p_provider)
       and v_order.provider_reference = p_provider_reference
       and v_order.amount_irr = p_verified_amount_irr then
      return jsonb_build_object('ok',true,'duplicate',true,'order_id',v_order.id);
    end if;
    raise exception 'payment_order_already_verified' using errcode = '55000';
  end if;

  if v_order.status not in ('created','pending') then
    raise exception 'payment_order_not_payable' using errcode = '55000';
  end if;
  if v_order.provider <> lower(p_provider) then
    raise exception 'payment_provider_mismatch' using errcode = '22023';
  end if;
  if v_order.amount_irr <> p_verified_amount_irr then
    raise exception 'payment_amount_mismatch' using errcode = '22023';
  end if;

  select * into v_plan
  from private.external_student_payment_plans
  where plan_code = v_order.plan_code;

  if not found or not v_plan.is_active then
    raise exception 'payment_plan_disabled' using errcode = '55000';
  end if;

  update private.external_student_payment_orders
  set status = 'verified',
      provider_reference = p_provider_reference,
      verified_at = v_now,
      verification_payload = coalesce(p_verification_payload,'{}'::jsonb),
      failure_code = null,
      failure_message = null,
      updated_at = v_now
  where id = v_order.id;

  insert into public.external_student_memberships (
    user_id, plan_code, status, grade, field_of_study, activated_at,
    expires_at, payment_order_id, created_at, updated_at
  ) values (
    v_order.user_id, v_order.plan_code, 'active', v_order.grade,
    v_order.field_of_study, v_now,
    case when v_plan.duration_days is null then null else v_now + make_interval(days => v_plan.duration_days) end,
    v_order.id, v_now, v_now
  )
  on conflict (user_id) do update
    set plan_code = excluded.plan_code,
        status = excluded.status,
        grade = excluded.grade,
        field_of_study = excluded.field_of_study,
        activated_at = excluded.activated_at,
        expires_at = excluded.expires_at,
        payment_order_id = excluded.payment_order_id,
        updated_at = excluded.updated_at
    where public.external_student_memberships.status <> 'active'
  returning * into v_membership;

  if not found then
    select * into v_membership
    from public.external_student_memberships
    where user_id = v_order.user_id;

    insert into private.external_student_payment_attempts(order_id,provider,action,outcome,error_code)
    values (v_order.id,v_order.provider,'payment_finalize','rejected','membership_already_active');

    return jsonb_build_object('ok',true,'order_id',v_order.id,'membership_already_active',true);
  end if;

  insert into private.external_student_payment_attempts(order_id,provider,action,outcome,http_status)
  values (v_order.id,v_order.provider,'payment_finalize','succeeded',200);

  return jsonb_build_object('ok',true,'order_id',v_order.id,'membership_active',true);
end;
$$;

create or replace function public.atrak_record_external_payment_webhook_event(
  p_provider text,
  p_event_id text,
  p_event_type text,
  p_order_id uuid,
  p_payload_sha256 text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_rows integer;
begin
  insert into private.external_student_payment_webhook_events(
    provider,event_id,event_type,order_id,payload_sha256,status
  ) values (
    lower(p_provider),p_event_id,left(coalesce(p_event_type,''),100),p_order_id,p_payload_sha256,'received'
  )
  on conflict (provider,event_id) do nothing;

  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

create or replace function public.atrak_record_external_payment_attempt(
  p_order_id uuid,
  p_provider text,
  p_action text,
  p_outcome text,
  p_http_status smallint default null,
  p_error_code text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  insert into private.external_student_payment_attempts(
    order_id,provider,action,outcome,http_status,error_code
  ) values (
    p_order_id,lower(p_provider),left(p_action,60),p_outcome,p_http_status,left(p_error_code,80)
  );
end;
$$;

revoke all on function public.atrak_create_external_payment_order(uuid,text,text,uuid) from public, anon, authenticated;
revoke all on function public.atrak_set_external_payment_checkout(uuid,uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.atrak_mark_external_payment_failed(uuid,text,text,smallint) from public, anon, authenticated;
revoke all on function public.atrak_get_external_payment_order(uuid,uuid) from public, anon, authenticated;
revoke all on function public.atrak_finalize_external_payment_order(uuid,text,text,bigint,jsonb) from public, anon, authenticated;
revoke all on function public.atrak_record_external_payment_webhook_event(text,text,text,uuid,text) from public, anon, authenticated;
revoke all on function public.atrak_record_external_payment_attempt(uuid,text,text,text,smallint,text) from public, anon, authenticated;

grant execute on function public.atrak_create_external_payment_order(uuid,text,text,uuid) to service_role;
grant execute on function public.atrak_set_external_payment_checkout(uuid,uuid,text,text,text) to service_role;
grant execute on function public.atrak_mark_external_payment_failed(uuid,text,text,smallint) to service_role;
grant execute on function public.atrak_get_external_payment_order(uuid,uuid) to service_role;
grant execute on function public.atrak_finalize_external_payment_order(uuid,text,text,bigint,jsonb) to service_role;
grant execute on function public.atrak_record_external_payment_webhook_event(text,text,text,uuid,text) to service_role;
grant execute on function public.atrak_record_external_payment_attempt(uuid,text,text,text,smallint,text) to service_role;
