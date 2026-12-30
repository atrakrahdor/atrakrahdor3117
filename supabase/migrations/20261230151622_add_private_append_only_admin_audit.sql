-- Append-only administrative audit trail.
-- Stores actor, operation, target key and field names only; never stores row values,
-- passwords, national IDs, notification bodies, tokens, or other student content.
CREATE TABLE IF NOT EXISTS private.atrak_admin_audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_user_id uuid NULL,
  actor_role text NOT NULL DEFAULT 'unknown',
  actor_aal text NOT NULL DEFAULT 'aal1',
  table_name text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('INSERT','UPDATE','DELETE')),
  record_key text NULL,
  changed_fields text[] NOT NULL DEFAULT ARRAY[]::text[]
);

CREATE INDEX IF NOT EXISTS atrak_admin_audit_created_at_idx
  ON private.atrak_admin_audit_events (created_at DESC);
CREATE INDEX IF NOT EXISTS atrak_admin_audit_actor_idx
  ON private.atrak_admin_audit_events (actor_user_id, created_at DESC);

ALTER TABLE private.atrak_admin_audit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.atrak_admin_audit_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE private.atrak_admin_audit_events TO service_role;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE private.atrak_admin_audit_events FROM service_role;

CREATE OR REPLACE FUNCTION private.capture_atrak_admin_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_old jsonb := CASE WHEN TG_OP IN ('UPDATE','DELETE') THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
  v_new jsonb := CASE WHEN TG_OP IN ('INSERT','UPDATE') THEN to_jsonb(NEW) ELSE '{}'::jsonb END;
  v_key text;
  v_field text;
  v_fields text[] := ARRAY[]::text[];
BEGIN
  IF TG_OP = 'UPDATE' THEN
    FOR v_field IN
      SELECT keys.key
      FROM (
        SELECT jsonb_object_keys(v_old) AS key
        UNION
        SELECT jsonb_object_keys(v_new) AS key
      ) AS keys
      ORDER BY keys.key
    LOOP
      IF v_old -> v_field IS DISTINCT FROM v_new -> v_field THEN
        v_fields := array_append(v_fields, v_field);
      END IF;
    END LOOP;
  ELSIF TG_OP = 'INSERT' THEN
    SELECT COALESCE(array_agg(k ORDER BY k), ARRAY[]::text[])
      INTO v_fields
      FROM jsonb_object_keys(v_new) AS k;
  ELSE
    SELECT COALESCE(array_agg(k ORDER BY k), ARRAY[]::text[])
      INTO v_fields
      FROM jsonb_object_keys(v_old) AS k;
  END IF;

  v_key := COALESCE(
    v_new ->> 'id', v_new ->> 'user_id', v_new ->> 'slot',
    v_new ->> 'key', v_new ->> 'ticket_code',
    v_old ->> 'id', v_old ->> 'user_id', v_old ->> 'slot',
    v_old ->> 'key', v_old ->> 'ticket_code'
  );

  INSERT INTO private.atrak_admin_audit_events (
    actor_user_id, actor_role, actor_aal, table_name,
    operation, record_key, changed_fields
  )
  VALUES (
    auth.uid(),
    COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), session_user),
    COALESCE(NULLIF(auth.jwt() ->> 'aal', ''), 'aal1'),
    TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME,
    TG_OP,
    left(v_key, 200),
    v_fields
  );

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.capture_atrak_admin_audit() FROM PUBLIC, anon, authenticated, service_role;

DO $triggers$
DECLARE
  table_name text;
  target_tables text[] := ARRAY[
    'admins',
    'student_access',
    'site_state',
    'site_text_edits',
    'site_news',
    'announcement_media',
    'atrak_notifications',
    'atrak_news_inbox',
    'atrak_news_engine_settings',
    'external_student_profiles',
    'external_student_memberships',
    'atrak_issue_reports'
  ];
BEGIN
  FOREACH table_name IN ARRAY target_tables LOOP
    IF to_regclass('public.' || quote_ident(table_name)) IS NOT NULL THEN
      EXECUTE format(
        'DROP TRIGGER IF EXISTS %I ON public.%I',
        'atrak_admin_audit_' || table_name,
        table_name
      );
      EXECUTE format(
        'CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I '
        'FOR EACH ROW EXECUTE FUNCTION private.capture_atrak_admin_audit()',
        'atrak_admin_audit_' || table_name,
        table_name
      );
    END IF;
  END LOOP;
END;
$triggers$;
