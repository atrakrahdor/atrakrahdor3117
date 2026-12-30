-- Remove mandatory administrator MFA while preserving administrator membership checks and audit logging.
DROP POLICY IF EXISTS atrak_require_aal2_when_mfa_enrolled ON public.student_access;
DROP POLICY IF EXISTS atrak_require_aal2_when_mfa_enrolled ON public.site_state;
DROP POLICY IF EXISTS atrak_require_aal2_when_mfa_enrolled ON public.site_text_edits;
DROP POLICY IF EXISTS atrak_require_aal2_when_mfa_enrolled ON public.site_news;
DROP POLICY IF EXISTS atrak_require_aal2_when_mfa_enrolled ON public.announcement_media;
DROP POLICY IF EXISTS atrak_require_aal2_when_mfa_enrolled ON public.atrak_notifications;
DROP POLICY IF EXISTS atrak_require_aal2_when_mfa_enrolled ON public.atrak_news_inbox;
DROP POLICY IF EXISTS atrak_require_aal2_when_mfa_enrolled ON public.atrak_news_engine_settings;
DROP POLICY IF EXISTS atrak_require_aal2_when_mfa_enrolled ON public.external_student_profiles;
DROP POLICY IF EXISTS atrak_require_aal2_when_mfa_enrolled ON public.external_student_memberships;
DROP POLICY IF EXISTS atrak_require_aal2_when_mfa_enrolled ON public.atrak_issue_reports;

DROP FUNCTION IF EXISTS public.atrak_current_user_mfa_enrolled();
DROP FUNCTION IF EXISTS private.atrak_current_user_mfa_enrolled();
DROP FUNCTION IF EXISTS public.atrak_admin_mfa_is_enrolled(uuid);

REVOKE USAGE ON SCHEMA private FROM authenticated;
