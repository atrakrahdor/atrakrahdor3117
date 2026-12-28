-- Remove non-row-level table privileges that bypass RLS semantics or enable
-- structural operations from browser roles. Ordinary SELECT/INSERT/UPDATE/DELETE
-- grants and the existing RLS policies are deliberately preserved.
REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
ON ALL TABLES IN SCHEMA public
FROM anon, authenticated;
