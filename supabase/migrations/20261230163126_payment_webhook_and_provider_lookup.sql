
create or replace function public.atrak_get_external_payment_order_for_provider(p_order_id uuid)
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
  where id = p_order_id;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'order_id',v_order.id,
    'user_id',v_order.user_id,
    'plan_code',v_order.plan_code,
    'provider',v_order.provider,
    'provider_authority',v_order.provider_authority,
    'provider_reference',v_order.provider_reference,
    'status',v_order.status,
    'amount_irr',v_order.amount_irr,
    'currency_code',v_order.currency_code,
    'grade',v_order.grade,
    'field_of_study',v_order.field_of_study,
    'expires_at',v_order.expires_at
  );
end;
$$;

create or replace function public.atrak_update_external_payment_webhook_event(
  p_provider text,
  p_event_id text,
  p_status text,
  p_order_id uuid default null,
  p_error_code text default null
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_rows integer;
begin
  if p_status not in ('processed','ignored','failed') then
    raise exception 'invalid_webhook_status' using errcode = '22023';
  end if;

  update private.external_student_payment_webhook_events
  set status = p_status,
      order_id = coalesce(p_order_id,order_id),
      error_code = left(p_error_code,80),
      processed_at = now()
  where provider = lower(p_provider)
    and event_id = p_event_id;

  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

revoke all on function public.atrak_get_external_payment_order_for_provider(uuid) from public, anon, authenticated;
revoke all on function public.atrak_update_external_payment_webhook_event(text,text,text,uuid,text) from public, anon, authenticated;
grant execute on function public.atrak_get_external_payment_order_for_provider(uuid) to service_role;
grant execute on function public.atrak_update_external_payment_webhook_event(text,text,text,uuid,text) to service_role;
