-- Keep the MFA-check helper out of the exposed public API schema.
CREATE OR REPLACE FUNCTION private.atrak_current_user_mfa_enrolled()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM auth.mfa_factors AS f
    WHERE f.user_id = (SELECT auth.uid())
      AND f.status = 'verified'
      AND f.factor_type IN ('totp','phone')
  );
$function$;

REVOKE ALL ON FUNCTION private.atrak_current_user_mfa_enrolled() FROM PUBLIC, anon, service_role;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.atrak_current_user_mfa_enrolled() TO authenticated;

REVOKE ALL ON FUNCTION public.atrak_current_user_mfa_enrolled() FROM PUBLIC, anon, authenticated, service_role;

DO $policies$
DECLARE
  t text;
  targets text[] := ARRAY[
    'student_access','site_state','site_text_edits','site_news',
    'announcement_media','atrak_notifications','atrak_news_inbox',
    'atrak_news_engine_settings','external_student_profiles',
    'external_student_memberships','atrak_issue_reports'
  ];
  policy_name text := 'atrak_require_aal2_when_mfa_enrolled';
BEGIN
  FOREACH t IN ARRAY targets LOOP
    IF to_regclass('public.' || quote_ident(t)) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_name, t);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT private.atrak_current_user_mfa_enrolled() OR (SELECT auth.jwt() ->> ''aal'') = ''aal2'') WITH CHECK (NOT private.atrak_current_user_mfa_enrolled() OR (SELECT auth.jwt() ->> ''aal'') = ''aal2'')',
        policy_name, t
      );
    END IF;
  END LOOP;
END;
$policies$;
