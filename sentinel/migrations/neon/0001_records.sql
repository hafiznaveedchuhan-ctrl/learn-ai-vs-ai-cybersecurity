-- Sentinel's business records in Neon: cases, evidence, comments, proposed actions, company policy and the audit log.
-- Every table carries org_id (the Better Auth organization id) and has row-level security ENABLED and FORCED,
-- with one policy that compares org_id with current_setting('app.tenant_id', true) for both USING and WITH CHECK.
-- When app.tenant_id is not set, current_setting(..., true) is NULL, NULL = org_id is never true, and no row shows.
-- Run as the database owner (Neon SQL Editor, or psql with the owner's connection), once, in order.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- The Worker's privileges live on this group role. It can't log in and can't bypass row-level security.
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sentinel_app') THEN
		CREATE ROLE sentinel_app NOLOGIN NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
	END IF;
END $$;

-- A case. `number` counts per company (C-1, C-2, ...), so a company's numbers say nothing about any other company.
CREATE TABLE cases (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	org_id text NOT NULL,
	number integer NOT NULL CHECK (number > 0),
	title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
	severity text NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
	status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
	alert_id text,
	opened_by text NOT NULL,
	opened_at timestamptz NOT NULL DEFAULT now(),
	closed_by text,
	closed_at timestamptz,
	UNIQUE (org_id, number),
	UNIQUE (org_id, id)
);

-- Evidence and comments point at a case of the SAME company: the foreign keys include org_id.
CREATE TABLE evidence (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	org_id text NOT NULL,
	case_id uuid NOT NULL,
	kind text NOT NULL CHECK (kind IN ('alert', 'log', 'note')),
	summary text NOT NULL CHECK (length(summary) BETWEEN 1 AND 1000),
	added_by text NOT NULL,
	added_at timestamptz NOT NULL DEFAULT now(),
	FOREIGN KEY (org_id, case_id) REFERENCES cases (org_id, id)
);

CREATE TABLE case_comments (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	org_id text NOT NULL,
	case_id uuid NOT NULL,
	author text NOT NULL,
	body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
	created_at timestamptz NOT NULL DEFAULT now(),
	FOREIGN KEY (org_id, case_id) REFERENCES cases (org_id, id)
);

-- A proposed action and, later, its approval. The approver can never be the person who proposed it.
CREATE TABLE proposals (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	org_id text NOT NULL,
	number integer NOT NULL CHECK (number > 0),
	case_id uuid NOT NULL,
	action text NOT NULL CHECK (action IN ('block_address', 'isolate_host', 'disable_account')),
	target text NOT NULL CHECK (length(target) BETWEEN 1 AND 200),
	proposed_by text NOT NULL,
	proposed_at timestamptz NOT NULL DEFAULT now(),
	status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved')),
	approved_by text,
	approved_at timestamptz,
	UNIQUE (org_id, number),
	FOREIGN KEY (org_id, case_id) REFERENCES cases (org_id, id),
	CHECK (approved_by IS NULL OR approved_by <> proposed_by),
	CHECK ((status = 'approved') = (approved_by IS NOT NULL))
);

-- Company policy that only the CISO may change (for now: how long a proposal waits for approval).
CREATE TABLE policies (
	org_id text NOT NULL,
	key text NOT NULL CHECK (key IN ('approval_wait_minutes', 'max_open_cases')),
	value text NOT NULL CHECK (length(value) BETWEEN 1 AND 100),
	changed_by text NOT NULL,
	changed_at timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (org_id, key)
);

-- Who did what, when, with which result. Added to, never changed: see the trigger and the grants below.
-- It holds no free text from the call (no comment body), only the tool, the case or proposal number and the result.
CREATE TABLE audit_log (
	id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	org_id text NOT NULL,
	at timestamptz NOT NULL DEFAULT now(),
	actor text NOT NULL,
	role text NOT NULL,
	tool text NOT NULL,
	target text,
	result text NOT NULL CHECK (result IN ('ok', 'refused', 'not_found', 'invalid', 'error')),
	reason text
);

CREATE INDEX audit_log_org_at ON audit_log (org_id, at);

-- Nobody edits or deletes the trail, whatever their grants. (TRUNCATE is refused too.)
CREATE FUNCTION audit_log_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'audit_log is append-only';
END $$;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_log_is_append_only();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION audit_log_is_append_only();

-- Row-level security: enabled AND forced on every table, so even the tables' owner is filtered.
DO $$
DECLARE t text;
BEGIN
	FOREACH t IN ARRAY ARRAY['cases', 'evidence', 'case_comments', 'proposals', 'policies', 'audit_log'] LOOP
		EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
		EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
		EXECUTE format(
			'CREATE POLICY tenant_isolation ON %I USING (org_id = current_setting(''app.tenant_id'', true)) WITH CHECK (org_id = current_setting(''app.tenant_id'', true))',
			t
		);
	END LOOP;
END $$;

-- What the Worker may do. No DELETE anywhere; audit_log is INSERT and SELECT only.
REVOKE ALL ON cases, evidence, case_comments, proposals, policies, audit_log FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO sentinel_app;
GRANT SELECT, INSERT, UPDATE ON cases, proposals, policies TO sentinel_app;
GRANT SELECT, INSERT ON evidence, case_comments TO sentinel_app;
GRANT SELECT, INSERT ON audit_log TO sentinel_app;

COMMIT;
