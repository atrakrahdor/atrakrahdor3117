
create or replace function public.atrak_get_external_payment_plan_config(p_plan_code text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_plan private.external_student_payment_plans%rowtype;
begin
  select * into v_plan
  from private.external_student_payment_plans
  where plan_code = p_plan_code;

  if not found then
    return jsonb_build_object('configured',false,'active',false);
  end if;

  return jsonb_build_object(
    'configured',v_plan.amount_irr is not null and v_plan.amount_irr > 0,
    'active',v_plan.is_active,
    'plan_code',v_plan.plan_code,
    'amount_irr',v_plan.amount_irr,
    'currency_code',v_plan.currency_code,
    'duration_days',v_plan.duration_days
  );
end;
$$;

revoke all on function public.atrak_get_external_payment_plan_config(text) from public, anon, authenticated;
grant execute on function public.atrak_get_external_payment_plan_config(text) to service_role;
