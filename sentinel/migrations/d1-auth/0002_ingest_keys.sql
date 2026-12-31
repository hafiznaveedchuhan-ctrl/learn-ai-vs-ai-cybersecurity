-- Step 12: the keys senders use to post alerts. A key belongs to one company; /ingest takes the company
-- from the key, never from the alert. Only a hash is stored: the key itself is shown once, when it is made.
CREATE TABLE ingest_key (
	id TEXT PRIMARY KEY,
	organization_id TEXT NOT NULL REFERENCES organization (id) ON DELETE CASCADE,
	label TEXT NOT NULL,
	key_hash TEXT NOT NULL UNIQUE,
	created_at INTEGER NOT NULL,
	revoked_at INTEGER
);
CREATE INDEX ingest_key_org ON ingest_key (organization_id);
