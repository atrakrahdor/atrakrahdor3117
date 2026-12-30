alter table private.external_student_payment_plans
  add column if not exists subtitle text not null default '',
  add column if not exists badge_label text,
  add column if not exists theme_key text not null default 'hydrogen',
  add column if not exists sort_order smallint not null default 100,
  add column if not exists is_visible boolean not null default false,
  add column if not exists features jsonb not null default '[]'::jsonb;

alter table private.external_student_payment_orders
  add column if not exists plan_duration_days integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'external_student_payment_plans_features_array_chk' and conrelid = 'private.external_student_payment_plans'::regclass) then
    alter table private.external_student_payment_plans add constraint external_student_payment_plans_features_array_chk check (jsonb_typeof(features) = 'array');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'external_student_payment_plans_theme_key_chk' and conrelid = 'private.external_student_payment_plans'::regclass) then
    alter table private.external_student_payment_plans add constraint external_student_payment_plans_theme_key_chk check (theme_key in ('hydrogen','carbon','neon','gold','uranium'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'external_student_payment_orders_plan_duration_days_chk' and conrelid = 'private.external_student_payment_orders'::regclass) then
    alter table private.external_student_payment_orders add constraint external_student_payment_orders_plan_duration_days_chk check (plan_duration_days is null or plan_duration_days between 1 and 36500);
  end if;
end $$;

create index if not exists external_student_payment_plans_catalog_idx on private.external_student_payment_plans (sort_order, plan_code) where is_visible = true;

update private.external_student_payment_plans
set title = 'Uranium',
    subtitle = 'دسترسی مادام‌العمر به فضای آموزشی اترک',
    badge_label = 'بدون تمدید',
    theme_key = 'uranium',
    sort_order = 50,
    is_visible = true,
    features = '["کتابخانه و منابع متناسب با پایه و رشته","درس‌ها، جزوه‌ها و ویدئوهای منتشرشده","ابزارهای آموزشی، تقویم و محاسبات","دستیار هوشمند و امکانات تعاملی اترک","گزارش پیشرفت و پشتیبانی حساب"]'::jsonb,
    updated_at = now()
where plan_code = 'lifetime';

insert into private.external_student_payment_plans
  (plan_code,title,amount_irr,currency_code,duration_days,is_active,subtitle,badge_label,theme_key,sort_order,is_visible,features)
values
  ('hydrogen','Hydrogen',null,'IRR',30,false,'برای شروع و آشنایی با فضای یادگیری اترک','۳۰ روزه','hydrogen',10,true,'["کتابخانه و منابع متناسب با پایه و رشته","درس‌ها، جزوه‌ها و ویدئوهای منتشرشده","ابزارهای آموزشی، تقویم و محاسبات","دستیار هوشمند و امکانات تعاملی اترک","گزارش پیشرفت و پشتیبانی حساب"]'::jsonb),
  ('carbon','Carbon',null,'IRR',90,false,'یک بازهٔ سه‌ماهه برای ادامهٔ منظم آموزش','۹۰ روزه','carbon',20,true,'["کتابخانه و منابع متناسب با پایه و رشته","درس‌ها، جزوه‌ها و ویدئوهای منتشرشده","ابزارهای آموزشی، تقویم و محاسبات","دستیار هوشمند و امکانات تعاملی اترک","گزارش پیشرفت و پشتیبانی حساب"]'::jsonb),
  ('neon','Neon',null,'IRR',180,false,'دسترسی شش‌ماهه برای یک مسیر آموزشی پیوسته','۶ ماهه','neon',30,true,'["کتابخانه و منابع متناسب با پایه و رشته","درس‌ها، جزوه‌ها و ویدئوهای منتشرشده","ابزارهای آموزشی، تقویم و محاسبات","دستیار هوشمند و امکانات تعاملی اترک","گزارش پیشرفت و پشتیبانی حساب"]'::jsonb),
  ('gold','Gold',null,'IRR',365,false,'یک سال دسترسی کامل در طول سال تحصیلی','سالیانه','gold',40,true,'["کتابخانه و منابع متناسب با پایه و رشته","درس‌ها، جزوه‌ها و ویدئوهای منتشرشده","ابزارهای آموزشی، تقویم و محاسبات","دستیار هوشمند و امکانات تعاملی اترک","گزارش پیشرفت و پشتیبانی حساب"]'::jsonb)
on conflict (plan_code) do update
set title = excluded.title, duration_days = excluded.duration_days, subtitle = excluded.subtitle,
    badge_label = excluded.badge_label, theme_key = excluded.theme_key, sort_order = excluded.sort_order,
    is_visible = true, features = excluded.features, updated_at = now();

create or replace function public.atrak_list_external_payment_plans()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'plan_code', p.plan_code, 'title', p.title, 'subtitle', p.subtitle,
    'amount_irr', p.amount_irr, 'currency_code', p.currency_code,
    'duration_days', p.duration_days, 'is_active', p.is_active,
    'configured', (p.amount_irr is not null and p.amount_irr > 0),
    'is_visible', p.is_visible, 'theme_key', p.theme_key,
    'badge_label', p.badge_label, 'sort_order', p.sort_order, 'features', p.features
  ) order by p.sort_order,p.plan_code),'[]'::jsonb)
  from private.external_student_payment_plans p where p.is_visible = true;
$$;
revoke all on function public.atrak_list_external_payment_plans() from public, anon, authenticated;
grant execute on function public.atrak_list_external_payment_plans() to service_role;

create or replace function private.snapshot_external_payment_plan_duration()
returns trigger language plpgsql set search_path = ''
as $$
begin
  select p.duration_days into new.plan_duration_days
  from private.external_student_payment_plans p where p.plan_code = new.plan_code;
  return new;
end;
$$;
revoke all on function private.snapshot_external_payment_plan_duration() from public, anon, authenticated;
grant execute on function private.snapshot_external_payment_plan_duration() to service_role;
drop trigger if exists snapshot_external_payment_plan_duration on private.external_student_payment_orders;
create trigger snapshot_external_payment_plan_duration before insert on private.external_student_payment_orders
for each row execute function private.snapshot_external_payment_plan_duration();

do $$
declare
  v_definition text;
  v_old text := 'case when v_plan.duration_days is null then null else v_now + make_interval(days => v_plan.duration_days) end';
  v_new text := 'case when v_order.plan_duration_days is null then null else v_now + make_interval(days => v_order.plan_duration_days) end';
begin
  select pg_get_functiondef(p.oid) into v_definition
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'atrak_finalize_external_payment_order' and p.pronargs = 5;
  if v_definition is null then raise exception 'finalize_payment_function_not_found'; end if;
  if position(v_old in v_definition) = 0 then raise exception 'finalize_payment_duration_expression_not_found'; end if;
  execute replace(v_definition, v_old, v_new);
end $$;