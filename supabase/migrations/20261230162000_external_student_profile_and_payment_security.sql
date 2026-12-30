-- Expanded external-student profile and server-enforced payment entitlement.
-- Additive only: existing profiles are retained and marked completion version 1.
-- Direct browser access remains denied by the existing RLS policies.

alter table public.external_student_profiles
  add column if not exists province text,
  add column if not exists city text,
  add column if not exists school_type text,
  add column if not exists guardian_full_name text,
  add column if not exists guardian_mobile text,
  add column if not exists guardian_consent_at timestamptz,
  add column if not exists guardian_consent_version text,
  add column if not exists guardian_phone_verified_at timestamptz,
  add column if not exists education_goal text,
  add column if not exists learning_preference text,
  add column if not exists profile_completion_version smallint not null default 1;

do $$
begin
  if not exists (select 1 from pg_constraint where conname='external_student_profiles_province_check' and conrelid='public.external_student_profiles'::regclass) then
    alter table public.external_student_profiles add constraint external_student_profiles_province_check
      check (province is null or province = any (array[
        'آذربایجان شرقی','آذربایجان غربی','اردبیل','اصفهان','البرز','ایلام','بوشهر','تهران',
        'چهارمحال و بختیاری','خراسان جنوبی','خراسان رضوی','خراسان شمالی','خوزستان','زنجان',
        'سمنان','سیستان و بلوچستان','فارس','قزوین','قم','کردستان','کرمان','کرمانشاه',
        'کهگیلویه و بویراحمد','گلستان','گیلان','لرستان','مازندران','مرکزی','هرمزگان','همدان','یزد'
      ]::text[]));
  end if;
  if not exists (select 1 from pg_constraint where conname='external_student_profiles_city_check' and conrelid='public.external_student_profiles'::regclass) then
    alter table public.external_student_profiles add constraint external_student_profiles_city_check
      check (city is null or char_length(btrim(city)) between 2 and 60);
  end if;
  if not exists (select 1 from pg_constraint where conname='external_student_profiles_school_type_check' and conrelid='public.external_student_profiles'::regclass) then
    alter table public.external_student_profiles add constraint external_student_profiles_school_type_check
      check (school_type is null or school_type = any (array['دولتی','غیردولتی','نمونه دولتی','تیزهوشان','شاهد','آموزش از راه دور','سایر']::text[]));
  end if;
  if not exists (select 1 from pg_constraint where conname='external_student_profiles_guardian_name_check' and conrelid='public.external_student_profiles'::regclass) then
    alter table public.external_student_profiles add constraint external_student_profiles_guardian_name_check
      check (guardian_full_name is null or char_length(btrim(guardian_full_name)) between 3 and 80);
  end if;
  if not exists (select 1 from pg_constraint where conname='external_student_profiles_guardian_mobile_check' and conrelid='public.external_student_profiles'::regclass) then
    alter table public.external_student_profiles add constraint external_student_profiles_guardian_mobile_check
      check (guardian_mobile is null or guardian_mobile ~ '^09[0-9]{9}$');
  end if;
  if not exists (select 1 from pg_constraint where conname='external_student_profiles_goal_check' and conrelid='public.external_student_profiles'::regclass) then
    alter table public.external_student_profiles add constraint external_student_profiles_goal_check
      check (education_goal is null or education_goal = any (array['تقویت درسی','امتحانات مدرسه','آمادگی کنکور','آزمون‌های ورودی','مهارت‌آموزی','سایر']::text[]));
  end if;
  if not exists (select 1 from pg_constraint where conname='external_student_profiles_learning_preference_check' and conrelid='public.external_student_profiles'::regclass) then
    alter table public.external_student_profiles add constraint external_student_profiles_learning_preference_check
      check (learning_preference is null or learning_preference = any (array['ترکیبی','متن و جزوه','ویدئوی آموزشی','تمرین و آزمون']::text[]));
  end if;
  if not exists (select 1 from pg_constraint where conname='external_student_profiles_completion_version_check' and conrelid='public.external_student_profiles'::regclass) then
    alter table public.external_student_profiles add constraint external_student_profiles_completion_version_check
      check (profile_completion_version between 1 and 2);
  end if;
  if not exists (select 1 from pg_constraint where conname='external_student_memberships_active_requires_order' and conrelid='public.external_student_memberships'::regclass) then
    alter table public.external_student_memberships add constraint external_student_memberships_active_requires_order
      check (status <> 'active' or payment_order_id is not null);
  end if;
end $$;

create or replace function private.enforce_external_student_membership_payment()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_valid boolean := false;
begin
  if new.status = 'active' then
    select exists (
      select 1
      from private.external_student_payment_orders o
      where o.id = new.payment_order_id
        and o.user_id = new.user_id
        and o.plan_code = new.plan_code
        and o.grade = new.grade
        and o.field_of_study = new.field_of_study
        and o.status = 'verified'
        and o.verified_at is not null
        and nullif(btrim(o.provider_reference), '') is not null
        and o.amount_irr > 0
    ) into v_valid;

    if not v_valid then
      raise exception 'Active external student membership requires a matching verified payment order.'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_external_student_membership_payment() from public, anon, authenticated;
grant execute on function private.enforce_external_student_membership_payment() to service_role;

drop trigger if exists enforce_external_student_membership_payment on public.external_student_memberships;
create trigger enforce_external_student_membership_payment
before insert or update of status, payment_order_id, user_id, plan_code, grade, field_of_study
on public.external_student_memberships
for each row execute function private.enforce_external_student_membership_payment();

create or replace function public.atrak_external_student_payment_is_verified(
  p_user_id uuid,
  p_payment_order_id uuid,
  p_plan_code text,
  p_grade smallint,
  p_field_of_study text
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, private
as $$
  select exists (
    select 1
    from private.external_student_payment_orders o
    where o.id = p_payment_order_id
      and o.user_id = p_user_id
      and o.plan_code = p_plan_code
      and o.grade = p_grade
      and o.field_of_study = p_field_of_study
      and o.status = 'verified'
      and o.verified_at is not null
      and nullif(btrim(o.provider_reference), '') is not null
      and o.amount_irr > 0
  );
$$;

revoke all on function public.atrak_external_student_payment_is_verified(uuid, uuid, text, smallint, text) from public, anon, authenticated;
grant execute on function public.atrak_external_student_payment_is_verified(uuid, uuid, text, smallint, text) to service_role;
