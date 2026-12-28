-- Tables created by the postgres migration role must not inherit
-- non-row-level privileges for browser roles. Supabase-managed supabase_admin
-- defaults are managed by the platform and are audited separately.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLES
FROM anon, authenticated;
