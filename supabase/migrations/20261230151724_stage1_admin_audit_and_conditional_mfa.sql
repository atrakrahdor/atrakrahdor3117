-- Service-role-only helper: tells trusted Edge Functions whether an admin
-- has a verified MFA factor. AAL2 is required only after enrollment.
CREATE OR REPLACE FUNCTION public.atrak_admin_mfa_is_enrolled(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM auth.mfa_factors AS f
    WHERE f.user_id = p_user_id
      AND f.status = 'verified'
      AND f.factor_type IN ('totp','phone')
  );
$function$;

REVOKE ALL ON FUNCTION public.atrak_admin_mfa_is_enrolled(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atrak_admin_mfa_is_enrolled(uuid) TO service_role;

-- Trusted Edge Functions call this to associate a service-role write with
-- the human admin whose bearer token was verified by Auth. No values are logged.
CREATE OR REPLACE FUNCTION public.atrak_record_admin_audit(
  p_actor_user_id uuid,
  p_action text,
  p_entity text,
  p_entity_id text DEFAULT NULL,
  p_changed_fields text[] DEFAULT ARRAY[]::text[],
  p_actor_aal text DEFAULT 'aal1'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_fields text[];
BEGIN
  IF p_actor_user_id IS NULL
     OR p_action IS NULL OR p_action !~ '^[a-z0-9_.:-]{1,64}$'
     OR p_entity IS NULL OR p_entity !~ '^[a-z0-9_.-]{1,80}$'
     OR p_actor_aal NOT IN ('aal1','aal2') THEN
    RAISE EXCEPTION 'invalid audit event';
  END IF;

  v_fields := COALESCE(p_changed_fields, ARRAY[]::text[]);
  IF cardinality(v_fields) > 30 THEN
    RAISE EXCEPTION 'too many audit field names';
  END IF;

  INSERT INTO private.atrak_admin_audit_events (
    actor_user_id, actor_role, actor_aal, table_name,
    operation, record_key, changed_fields
  )
  VALUES (
    p_actor_user_id, 'edge_service_role', p_actor_aal,
    'edge.' || p_entity, 'UPDATE', left(COALESCE(p_entity_id,''),200),
    array_prepend('action:' || p_action, v_fields)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.atrak_record_admin_audit(uuid,text,text,text,text[],text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atrak_record_admin_audit(uuid,text,text,text,text[],text)
  TO service_role;

-- When an account has enrolled MFA, its direct Data API access must carry AAL2.
-- Before enrollment, existing users continue to work exactly as before.
DO $policies$
DECLARE
  t text;
  targets text[] := ARRAY[
    'admins','student_access','site_state','site_text_edits','site_news',
    'announcement_media','atrak_notifications','atrak_news_inbox',
    'atrak_news_engine_settings','external_student_profiles',
    'external_student_memberships','atrak_issue_reports'
  ];
  policy_name text := 'atrak_require_aal2_when_mfa_enrolled';
BEGIN
  FOREACH t IN ARRAY targets LOOP
    IF to_regclass('public.' || quote_ident(t)) IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM pg_policies
         WHERE schemaname='public' AND tablename=t AND policyname=policy_name
       ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.atrak_admin_mfa_is_enrolled((SELECT auth.uid())) OR (SELECT auth.jwt() ->> ''aal'') = ''aal2'') WITH CHECK (NOT public.atrak_admin_mfa_is_enrolled((SELECT auth.uid())) OR (SELECT auth.jwt() ->> ''aal'') = ''aal2'')',
        policy_name, t
      );
    END IF;
  END LOOP;
END;
$policies$;
