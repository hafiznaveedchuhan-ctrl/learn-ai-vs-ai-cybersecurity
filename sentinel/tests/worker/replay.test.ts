// Step 12, instruction 7: replay the recorded day through ingest, replay it again, then flood it with duplicates.
// The numbers are printed as REPLAY lines; step-12-a-worker-that-wakes/evidence/replay.txt keeps a run's output.
import { describe, expect, it } from "vitest";
import day from "../../test/samples/recorded-day.jsonl?raw";
import { company, drain, e, keyFor, neon, post, takeQueued } from "./helpers.ts";
import { deskFor } from "../../src/index.ts";
import { sweepAll } from "../../src/sweep.ts";
import type { AlertMessage } from "../../src/queue/message.ts";

const lines = day.split("\n").filter((l) => l.trim());
const report = (what: string, data: unknown) => console.log(`REPLAY ${what} ${JSON.stringify(data)}`);

// Sends every line with the key of the company it says it belongs to (a line that names no known company
// is sent with Valmora's key, so the key's company decides and the line is refused).
async function replay() {
	const keys = { valmora: await keyFor("valmora"), "northwind-test": await keyFor("northwind-test") } as Record<string, string>;
	const status: Record<number, number> = {};
	const reasons: Record<string, number> = {};
	for (const line of lines) {
		let org = "valmora";
		try {
			const v = JSON.parse(line) as { org?: unknown };
			if (typeof v.org === "string" && keys[v.org]) org = v.org;
		} catch {}
		const res = await post(line, keys[org]);
		status[res.status] = (status[res.status] ?? 0) + 1;
		if (res.status >= 400) {
			const r = ((await res.json()) as { reason?: string }).reason ?? "?";
			const short = r.replace(/\d+/g, "N").slice(0, 60);
			reasons[short] = (reasons[short] ?? 0) + 1;
		}
	}
	return { status, reasons };
}

async function counts(orgId: string) {
	return neon(orgId, async (sql) => {
		const [a] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM alerts`;
		const s = await sql<{ status: string; n: number }[]>`SELECT status, count(*)::int AS n FROM cases GROUP BY status ORDER BY status`;
		return { alerts: a!.n, cases: Object.fromEntries(s.map((r) => [r.status, r.n])) };
	});
}

let firstMessages: AlertMessage[] = [];

describe("a recorded day (550 synthetic lines: 500 Valmora, 50 Northwind Test)", () => {
	it("files every good alert once, refuses the hostile and malformed lines, and keeps the companies apart", async () => {
		const v = await company("valmora");
		const nw = await company("northwind-test");
		const sent = await replay();
		report("ingest", sent);
		expect(sent.status[202]).toBe(540);
		expect((sent.status[400] ?? 0) + (sent.status[413] ?? 0)).toBe(10);

		firstMessages = takeQueued();
		const q = await drain(firstMessages);
		report("consumer", q);
		expect(q.filed + q.duplicates).toBe(540);
		// The day sends 40 alerts more than once (one of them three times): 41 repeated lines, each filed once.
		expect(q.duplicates).toBe(41);
		expect(q.retried).toBe(0);

		const before = { valmora: await counts(v.orgId), northwind: await counts(nw.orgId) };
		report("filed", before);
		expect(before.valmora.alerts).toBe(450);
		expect(before.northwind.alerts).toBe(49); // Northwind also sent one of its alerts twice

		const swept = await sweepAll(e, deskFor);
		report("sweep", swept.map((s) => ({ company: s.company, patterns: s.patterns.map((p) => ({ case: p.number, key: p.key, alerts: p.alerts, note: p.note })) })));
		const after = { valmora: await counts(v.orgId), northwind: await counts(nw.orgId) };
		report("after-sweep", after);
		const vp = swept.find((s) => s.company === "valmora")!.patterns.map((p) => p.key);
		const has = (keys: string[], prefix: string) => keys.some((k) => k.startsWith(prefix));
		expect(has(vp, "src_addr:203.0.113.66@2027-03-09T02")).toBe(true); // I1, the outside scan
		expect(has(vp, "src_addr:198.51.100.77@2027-03-09T03")).toBe(true); // I2, the password spraying
		const np = swept.find((s) => s.company === "northwind-test")!.patterns.map((p) => p.key);
		expect(has(np, "src_addr:198.51.100.200@2027-03-09T13")).toBe(true); // Northwind's own small scan
		expect(np.some((k) => k.includes("203.0.113.66") || k.includes("198.51.100.77"))).toBe(false);
		// Through the queue, the consumer and the sweep, no row crossed: each company sees only its own alerts.
		const crossed = await neon(nw.orgId, (sql) => sql<{ n: number }[]>`SELECT count(*)::int AS n FROM alerts WHERE src_addr IN ('203.0.113.66', '198.51.100.77')`);
		expect(crossed[0]!.n).toBe(0);
		const own = await neon(v.orgId, (sql) => sql<{ n: number }[]>`SELECT count(*)::int AS n FROM alerts WHERE src_addr = '198.51.100.200'`);
		expect(own[0]!.n).toBe(0);
	});

	it("files nothing new when the same day is replayed", async () => {
		const v = await company("valmora");
		const before = await counts(v.orgId);
		const sent = await replay();
		const q = await drain(takeQueued());
		report("second-replay", { ingest: sent.status, consumer: q });
		expect(q.filed).toBe(0);
		expect(q.duplicates).toBe(540);
		expect(await counts(v.orgId)).toEqual(before);
	});

	it("takes a flood of 5,000 duplicates in one go: every message acknowledged, nothing filed, nothing for the dead-letter queue", async () => {
		const v = await company("valmora");
		const before = await counts(v.orgId);
		const flood = Array.from({ length: 5000 }, (_, i) => ({ ...firstMessages[i % firstMessages.length]!, requestId: `flood-${i}` }));
		const started = Date.now();
		const q = await drain(flood);
		const ms = Date.now() - started;
		// Cloudflare Queues bills about 3 operations per message (write, read, delete) at $0.40 per million
		// operations beyond the free allowance; duplicates never reach the model, so they cost no model tokens.
		const ops = flood.length * 3;
		report("flood", { messages: flood.length, batches: Math.ceil(flood.length / 100), ms, consumer: q, queueOperations: ops, queueCostUsd: +(ops * 0.4 / 1e6).toFixed(4), modelCalls: 0 });
		expect(q).toMatchObject({ filed: 0, duplicates: 5000, retried: 0, acked: 5000 });
		expect(await counts(v.orgId)).toEqual(before);
	});
});
