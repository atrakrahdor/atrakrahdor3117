-- Stage 1 security: pin SECURITY DEFINER function search_path values.
-- Non-destructive: no rows, policies, grants, or application behavior are removed.
-- Every application relation in these function bodies is schema-qualified.
ALTER FUNCTION public.atrak_ai_consume_guest_quota(text, integer)
  SET search_path = '';
ALTER FUNCTION public.atrak_ai_consume_quota(uuid, integer)
  SET search_path = '';
ALTER FUNCTION public.atrak_issue_consume_rate_limit(text, integer)
  SET search_path = '';
ALTER FUNCTION public.atrak_notify_admins_new_issue()
  SET search_path = '';
