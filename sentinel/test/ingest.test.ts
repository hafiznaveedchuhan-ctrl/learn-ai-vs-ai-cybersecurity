import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { refusedList } from "../src/quarantine.ts";
import { keyFor, takeQueued } from "../tests/worker/helpers.ts";

const good = JSON.stringify({
	org: "valmora", synthetic: true, source: "wazuh",
	event: { timestamp: "2027-03-09T09:40:12Z", rule: { id: "553", level: 7, description: "File deleted." }, agent: { name: "files", ip: "10.66.10.30" } },
});
// Since step 12 every sender needs its company's ingest key (tests/worker/queue.test.ts tests the key itself).
const post = async (body: string, ip = "192.0.2.10") =>
	exports.default.fetch("https://sentinel.test/ingest", {
		method: "POST",
		body,
		headers: { "cf-connecting-ip": ip, "content-type": "application/json", authorization: `Bearer ${await keyFor("valmora")}` },
	});

describe("POST /ingest in the Workers runtime", () => {
	it("accepts good input, returns the normalised alert and puts it on the queue", async () => {
		const res = await post(good);
		expect(res.status).toBe(202);
		expect(await res.json()).toMatchObject({ accepted: true, alert: { source: "wazuh", host: "files", severity: 2 } });
		expect(takeQueued()).toHaveLength(1);
	});

	it("answers 400 with the reason, and keeps the refused alert", async () => {
		const res = await post(good.replace('"level":7', '"level":"high"'), "192.0.2.66");
		expect(res.status).toBe(400);
		const body = (await res.json()) as { refused: boolean; reason: string };
		expect(body.refused).toBe(true);
		expect(body.reason).toMatch(/level/);
		const row = await env.QUARANTINE.prepare("SELECT sender, source, reason, sample FROM refused WHERE sender = ?").bind("192.0.2.66").first<{ sender: string; source: string; reason: string; sample: string }>();
		expect(row).toMatchObject({ sender: "192.0.2.66", source: "wazuh" });
		expect(row?.sample).toContain("high");
	});

	it("refuses broken JSON and keeps it", async () => {
		const res = await post('{"org":"valmora",', "192.0.2.67");
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({ reason: "not valid JSON" });
	});

	it("refuses a body over the size limit before reading it as JSON", async () => {
		const res = await post("x".repeat(70 * 1024), "192.0.2.68");
		expect(res.status).toBe(413);
	});

	it("groups refusals by sender and reason on one line each, for a person to read", async () => {
		for (let i = 0; i < 5; i++) await post("not json at all", "198.51.100.99");
		const lines = await refusedList(env.QUARANTINE);
		const line = lines.find((l) => l.sender === "198.51.100.99");
		expect(line).toMatchObject({ reason: "not valid JSON", count: 5, isNew: true });
	});

	it("keeps the refused list behind a token: no token set, no list", async () => {
		const res = await exports.default.fetch("https://sentinel.test/refused");
		expect(res.status).toBe(404);
	});

	it("only takes POST on /ingest", async () => {
		const res = await exports.default.fetch("https://sentinel.test/ingest");
		expect(res.status).toBe(405);
	});
});
