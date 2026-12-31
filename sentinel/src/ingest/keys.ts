// The keys senders use to post alerts to /ingest. A key belongs to exactly one company, and the company an alert
// is filed under comes from the key, never from the alert's own "org" field. Only a SHA-256 of each key is stored.
// Keys look like sik_<43 characters>; scripts/new-ingest-key.ts makes one and prints it once, in your terminal.

export type KeyOwner = { orgId: string; orgSlug: string; keyId: string };

const KEY = /^sik_[A-Za-z0-9_-]{43}$/;

export async function sha256Hex(text: string): Promise<string> {
	const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The bearer token from the request, if it has the shape of a key.
export function keyFrom(req: Request): string | undefined {
	const h = req.headers.get("authorization") ?? "";
	const m = /^Bearer\s+(\S+)$/.exec(h);
	return m && KEY.test(m[1]!) ? m[1] : undefined;
}

// Which company a key belongs to, or undefined for an unknown or revoked key.
export async function ownerOf(db: D1Database, key: string): Promise<KeyOwner | undefined> {
	const row = await db
		.prepare(
			`SELECT k.id AS keyId, o.id AS orgId, o.slug AS orgSlug FROM ingest_key k JOIN organization o ON o.id = k.organization_id
			 WHERE k.key_hash = ? AND k.revoked_at IS NULL`,
		)
		.bind(await sha256Hex(key))
		.first<KeyOwner>();
	return row ?? undefined;
}

// The company, checked again where the queue consumer and the sweep run: it must still exist.
export async function companyById(db: D1Database, orgId: string): Promise<{ orgId: string; orgSlug: string } | undefined> {
	const row = await db.prepare(`SELECT id AS orgId, slug AS orgSlug FROM organization WHERE id = ?`).bind(orgId).first<{ orgId: string; orgSlug: string }>();
	return row ?? undefined;
}

export async function allCompanies(db: D1Database): Promise<{ orgId: string; orgSlug: string }[]> {
	const { results } = await db.prepare(`SELECT id AS orgId, slug AS orgSlug FROM organization ORDER BY id`).all<{ orgId: string; orgSlug: string }>();
	return results;
}

// Makes a new key for a company and stores its hash. Returns the key: show it once, to the person who asked.
export async function makeKey(db: D1Database, orgId: string, label: string): Promise<string> {
	const raw = crypto.getRandomValues(new Uint8Array(32));
	const key = `sik_${btoa(String.fromCharCode(...raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
	await db
		.prepare(`INSERT INTO ingest_key (id, organization_id, label, key_hash, created_at) VALUES (?, ?, ?, ?, ?)`)
		.bind(crypto.randomUUID(), orgId, label.slice(0, 80), await sha256Hex(key), Date.now())
		.run();
	return key;
}
