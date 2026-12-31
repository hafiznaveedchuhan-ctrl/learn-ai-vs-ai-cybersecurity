// Makes an ingest key for one company, for a sender (the lab's Suricata, syslog or Wazuh forwarder).
// Run it yourself, in your own terminal:  node scripts/new-ingest-key.ts <company-slug> "<label>"
// It prints the key ONCE (put it in lab/secrets/, which git ignores; never in a file you commit) and the one
// command that stores only the key's SHA-256 in the sentinel-auth D1 database. The key itself is never stored.
import { createHash, randomBytes, randomUUID } from "node:crypto";

const [slug, label = "lab sender"] = process.argv.slice(2);
if (!slug || !/^[a-z0-9-]{1,40}$/.test(slug)) {
	console.error('usage: node scripts/new-ingest-key.ts <company-slug> "<label>"');
	process.exit(1);
}
const key = `sik_${randomBytes(32).toString("base64url")}`;
const hash = createHash("sha256").update(key).digest("hex");
const safeLabel = label.replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 80);
const sql =
	`INSERT INTO ingest_key (id, organization_id, label, key_hash, created_at) ` +
	`SELECT '${randomUUID()}', id, '${safeLabel}', '${hash}', ${Date.now()} FROM organization WHERE slug = '${slug}';`;

console.log(`Ingest key for ${slug} (shown once; keep it in lab/secrets/):\n${key}\n`);
console.log("Store its hash in the sentinel-auth D1 database (its id is in `npx cf d1 list`):");
console.log(`npx cf d1 query <sentinel-auth database id> --sql "${sql}"`);
