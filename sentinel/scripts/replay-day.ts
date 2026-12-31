// Replays a recorded day of synthetic alerts into a running Sentinel, the way the lab's senders would.
//   SENTINEL_URL=https://sentinel-step-12.<you>.workers.dev \
//   SENTINEL_KEY_VALMORA=sik_... SENTINEL_KEY_NORTHWIND=sik_... \
//   node scripts/replay-day.ts [test/samples/recorded-day.jsonl]
// Keys come from the environment only (made with scripts/new-ingest-key.ts); they are never printed.
// Prints how many lines were accepted and refused, with the refusal reasons.
import { readFileSync } from "node:fs";

const url = process.env["SENTINEL_URL"];
const keys: Record<string, string | undefined> = {
	valmora: process.env["SENTINEL_KEY_VALMORA"],
	"northwind-test": process.env["SENTINEL_KEY_NORTHWIND"],
};
if (!url || !keys["valmora"] || !keys["northwind-test"]) {
	console.error("set SENTINEL_URL, SENTINEL_KEY_VALMORA and SENTINEL_KEY_NORTHWIND first");
	process.exit(1);
}
const file = process.argv[2] ?? "test/samples/recorded-day.jsonl";
const lines = readFileSync(file, "utf8").split("\n").filter((l) => l.trim());
const status: Record<number, number> = {};
const reasons: Record<string, number> = {};
for (const line of lines) {
	let org = "valmora";
	try {
		const v = JSON.parse(line) as { org?: unknown };
		if (typeof v.org === "string" && keys[v.org]) org = v.org;
	} catch {}
	const res = await fetch(new URL("/ingest", url), { method: "POST", body: line, headers: { "content-type": "application/json", authorization: `Bearer ${keys[org]}` } });
	status[res.status] = (status[res.status] ?? 0) + 1;
	if (res.status >= 400) {
		const r = ((await res.json().catch(() => ({}))) as { reason?: string }).reason ?? String(res.status);
		reasons[r.slice(0, 80)] = (reasons[r.slice(0, 80)] ?? 0) + 1;
	}
}
console.log(JSON.stringify({ lines: lines.length, status, reasons }, null, 2));
