-- Step 12: alerts that arrive through the queue, filed once each, and the sweep's grouping.
-- Run as the database owner (Neon SQL Editor), once, after 0001 and 0002.

BEGIN;

-- A case can now be grouped into another (by the 15-minute sweep), carry the pattern the sweep noted,
-- and carry the plain-words summary and severity the investigation wrote.
ALTER TABLE cases DROP CONSTRAINT cases_status_check;
ALTER TABLE cases ADD CONSTRAINT cases_status_check CHECK (status IN ('open', 'closed', 'grouped'));
ALTER TABLE cases
	ADD COLUMN grouped_into uuid,
	ADD COLUMN pattern text CHECK (pattern IS NULL OR length(pattern) BETWEEN 1 AND 500),
	ADD COLUMN pattern_key text CHECK (pattern_key IS NULL OR length(pattern_key) BETWEEN 1 AND 300),
	ADD COLUMN summary text CHECK (summary IS NULL OR length(summary) BETWEEN 1 AND 2000),
	ADD COLUMN summary_severity text CHECK (summary_severity IS NULL OR summary_severity IN ('low', 'medium', 'high', 'critical')),
	ADD COLUMN summary_by text,
	ADD COLUMN summary_at timestamptz,
	ADD FOREIGN KEY (org_id, grouped_into) REFERENCES cases (org_id, id),
	ADD CHECK ((status = 'grouped') = (grouped_into IS NOT NULL));

-- One row per alert, ever. alert_key is the idempotency key: a hash of the company and the alert as the box
-- wrote it (without the sender's line number), so the same alert delivered or sent again finds its row.
CREATE TABLE alerts (
	org_id text NOT NULL,
	alert_key text NOT NULL CHECK (alert_key ~ '^[0-9a-f]{64}$'),
	request_id text NOT NULL CHECK (length(request_id) BETWEEN 1 AND 64),
	seq integer,
	source text NOT NULL CHECK (source IN ('suricata', 'syslog', 'wazuh')),
	asset text NOT NULL CHECK (length(asset) BETWEEN 1 AND 200),
	src_addr text CHECK (src_addr IS NULL OR length(src_addr) <= 64),
	title text NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
	severity smallint NOT NULL CHECK (severity BETWEEN 1 AND 4),
	seen_at timestamptz NOT NULL,
	received_at timestamptz NOT NULL DEFAULT now(),
	case_id uuid NOT NULL,
	PRIMARY KEY (org_id, alert_key),
	FOREIGN KEY (org_id, case_id) REFERENCES cases (org_id, id)
);

CREATE INDEX alerts_org_received ON alerts (org_id, received_at);
CREATE INDEX alerts_org_case ON alerts (org_id, case_id);

ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE alerts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON alerts
	USING (org_id = current_setting('app.tenant_id', true))
	WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- The Worker files alerts and may move one to the case the sweep groups it into. It never deletes one.
REVOKE ALL ON alerts FROM PUBLIC;
GRANT SELECT, INSERT ON alerts TO sentinel_app;
GRANT UPDATE (case_id) ON alerts TO sentinel_app;

COMMIT;
