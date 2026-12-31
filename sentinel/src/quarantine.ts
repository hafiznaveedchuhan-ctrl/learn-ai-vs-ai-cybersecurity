// The design call for step 9: a refused alert is not dropped. It is kept whole (up to 2,000 characters, with
// control characters escaped) with its reason and its sender, and a daily list counts each sender and each
// reason on one line, so a person sees every kind of refusal, including an attacker who breaks alerts on purpose.

const SCHEMA = `CREATE TABLE IF NOT EXISTS refused (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	received_at TEXT NOT NULL,
	sender TEXT NOT NULL,
	source TEXT,
	org TEXT,
	reason TEXT NOT NULL,
	bytes INTEGER NOT NULL,
	sample TEXT NOT NULL
)`;
const INDEX = `CREATE INDEX IF NOT EXISTS refused_by_group ON refused (sender, source, reason, received_at)`;

let ready: Promise<void> | undefined;
const ensure = (db: D1Database) => (ready ??= db.batch([db.prepare(SCHEMA), db.prepare(INDEX)]).then(() => undefined));

export type Refusal = { sender: string; source?: string | undefined; org?: string | undefined; reason: string; body: string; bytes: number };

export async function quarantine(db: D1Database, r: Refusal): Promise<void> {
	await ensure(db);
	// JSON.stringify escapes control characters, so the sample can't drive a person's terminal later.
	const sample = JSON.stringify(r.body.slice(0, 2_000));
	await db
		.prepare(`INSERT INTO refused (received_at, sender, source, org, reason, bytes, sample) VALUES (?, ?, ?, ?, ?, ?, ?)`)
		.bind(new Date().toISOString(), r.sender, r.source ?? null, r.org ?? null, r.reason.slice(0, 500), r.bytes, sample)
		.run();
}

export type ListLine = { sender: string; source: string | null; reason: string; count: number; first: string; last: string; isNew: boolean };

// One line per sender, source and reason over the last `hours`. Kinds first seen in the last day come first.
export async function refusedList(db: D1Database, hours = 24): Promise<ListLine[]> {
	await ensure(db);
	const since = new Date(Date.now() - hours * 3_600_000).toISOString();
	const day = new Date(Date.now() - 86_400_000).toISOString();
	const { results } = await db
		.prepare(
			`SELECT sender, source, reason, COUNT(*) AS count, MIN(received_at) AS first, MAX(received_at) AS last,
			        (SELECT MIN(received_at) FROM refused r2 WHERE r2.sender = r.sender AND r2.reason = r.reason
			           AND r2.source IS r.source) >= ? AS isNew
			 FROM refused r WHERE received_at >= ?
			 GROUP BY sender, source, reason
			 ORDER BY isNew DESC, count DESC LIMIT 200`,
		)
		.bind(day, since)
		.all<{ sender: string; source: string | null; reason: string; count: number; first: string; last: string; isNew: number }>();
	return results.map((r) => ({ ...r, isNew: r.isNew === 1 }));
}
