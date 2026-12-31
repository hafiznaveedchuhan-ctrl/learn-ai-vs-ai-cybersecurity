-- The login the Worker uses through Hyperdrive: sentinel_worker.
-- 1. Make the role yourself, in the Neon SQL Editor, typing your own long random password in place of the placeholder:
--      CREATE ROLE sentinel_worker WITH LOGIN PASSWORD 'PASTE-A-LONG-RANDOM-PASSWORD';
--    Make it with SQL, not on the console's Roles page: roles made there join neon_superuser, which can bypass
--    row-level security. Never save the password in this file or show it to your agent.
-- 2. Then run this file, as the owner, to give it the Worker's privileges and nothing more.
-- It inherits sentinel_app's grants. The checks below fail loudly if the login could get round row-level security.

BEGIN;

GRANT sentinel_app TO sentinel_worker;

DO $$ BEGIN
	IF EXISTS (
		SELECT 1 FROM pg_roles r
		WHERE (r.rolbypassrls OR r.rolsuper) AND pg_has_role('sentinel_worker', r.oid, 'MEMBER')
	) THEN
		RAISE EXCEPTION 'sentinel_worker is, or can become, a role with BYPASSRLS or superuser';
	END IF;
	IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND pg_has_role('sentinel_worker', tableowner, 'MEMBER')) THEN
		RAISE EXCEPTION 'sentinel_worker must not own, or act as the owner of, any table';
	END IF;
END $$;

COMMIT;
