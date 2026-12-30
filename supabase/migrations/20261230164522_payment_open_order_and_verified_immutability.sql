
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

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  select * into v_order
  from private.external_student_payment_orders
  where user_id = p_user_id
    and idempotency_key = p_idempotency_key
  limit 1;

  if found then
    if v_order.status in ('failed','refunded') then
      raise exception 'idempotency_key_consumed' using errcode = '55000';
    end if;
    if v_order.status in ('created','pending') then
      select * into v_membership
      from public.external_student_memberships
      where user_id = p_user_id
      for update;
      if found and v_membership.status = 'active'
         and (v_membership.expires_at is null or v_membership.expires_at > now()) then
        raise exception 'membership_already_active' using errcode = '55000';
      end if;
    end if;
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

  select count(*) into v_count
  from private.external_student_payment_orders
  where user_id = p_user_id
    and created_at > now() - interval '1 hour';

  if v_count >= 8 then
    raise exception 'payment_rate_limit' using errcode = '54000';
  end if;

  insert into private.external_student_payment_orders (
    user_id, plan_code, grade, field_of_study, provider, amount_irr,
    currency_code, status, idempotency_key, expires_at,
    request_payload, verification_payload, created_at, updated_at
  ) values (
    p_user_id, p_plan_code, v_profile.grade, v_profile.field_of_study,
    lower(p_provider), v_plan.amount_irr, v_plan.currency_code, 'created',
    p_idempotency_key, now() + interval '20 minutes',
    jsonb_build_object('source','external-student-dashboard','schema_version',2),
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
    provider,event_id,event_type,order_id,payload_sha256,status,received_at,processed_at,error_code
  ) values (
    lower(p_provider),p_event_id,left(coalesce(p_event_type,''),100),p_order_id,p_payload_sha256,
    'received',now(),null,null
  )
  on conflict (provider,event_id) do update
    set status = 'received',
        event_type = excluded.event_type,
        order_id = excluded.order_id,
        received_at = now(),
        processed_at = null,
        error_code = null
    where private.external_student_payment_webhook_events.payload_sha256 = excluded.payload_sha256
      and (
        private.external_student_payment_webhook_events.status = 'failed'
        or (
          private.external_student_payment_webhook_events.status = 'received'
          and private.external_student_payment_webhook_events.received_at < now() - interval '5 minutes'
        )
      );

  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

create or replace function private.protect_external_payment_verified_order()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('verified','refunded') then
      raise exception 'Verified payment orders are immutable and cannot be deleted.'
        using errcode = '23514';
    end if;
    return old;
  end if;

  if old.status = 'refunded' then
    raise exception 'Refunded payment orders are immutable.'
      using errcode = '23514';
  end if;

  if old.status = 'verified' then
    if new.status not in ('verified','refunded')
       or new.id <> old.id
       or new.user_id <> old.user_id
       or new.plan_code <> old.plan_code
       or new.grade <> old.grade
       or new.field_of_study <> old.field_of_study
       or new.provider <> old.provider
       or new.provider_authority is distinct from old.provider_authority
       or new.provider_reference is distinct from old.provider_reference
       or new.amount_irr <> old.amount_irr
       or new.currency_code <> old.currency_code
       or new.verified_at is distinct from old.verified_at
       or new.idempotency_key is distinct from old.idempotency_key
       or new.verification_payload is distinct from old.verification_payload then
      raise exception 'Verified payment order identity and evidence are immutable.'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.protect_external_payment_verified_order() from public, anon, authenticated;
grant execute on function private.protect_external_payment_verified_order() to service_role;

drop trigger if exists protect_external_payment_verified_order on private.external_student_payment_orders;
create trigger protect_external_payment_verified_order
before update or delete on private.external_student_payment_orders
for each row execute function private.protect_external_payment_verified_order();

create index if not exists external_student_payment_webhook_received_idx
  on private.external_student_payment_webhook_events(status, received_at desc);
