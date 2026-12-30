-- Keep the administrator's own membership row readable during AAL1 login.
-- The sign-in flow must verify membership before it can challenge TOTP.
-- The existing permissive policy limits the result to auth.uid().
-- All other management data and action endpoints still require AAL2 once MFA is enrolled.
DROP POLICY IF EXISTS atrak_require_aal2_when_mfa_enrolled ON public.admins;
