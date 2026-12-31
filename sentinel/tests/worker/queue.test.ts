// Step 12, instruction 3: the alert queue and a consumer that files each alert once.
import { describe, expect, it } from "vitest";
import config from "../../cloudflare.config.ts?raw";
import { batchOf, company, drain, e, failedLogin, keyFor, neon, post, takeQueued } from "./helpers.ts";
import { consume } from "../../src/queue/consumer.ts";
import { deskFor } from "../../src/index.ts";

const wazuh = (org: string, seq: number, ts = "2027-03-09T09:40:12Z") => ({
	org, synthetic: true, source: "wazuh", seq,
	event: { timestamp: ts, rule: { id: "553", level: 7, description: "File deleted." }, agent: { name: "files", ip: "10.66.10.30" } },
});

describe("POST /ingest needs a company's ingest key, and the key decides the company", () => {
	it("refuses an alert with no key, or with a key nobody issued, before reading it", async () => {
		expect((await post(wazuh("valmora", 1))).status).toBe(401);
		expect((await post(wazuh("valmora", 1), `sik_${"A".repeat(43)}`)).status).toBe(401);
		expect(takeQueued()).toHaveLength(0);
	});

	it("refuses an alert that names another company than its key, and files it under neither", async () => {
		const res = await post(wazuh("northwind-test", 2), await keyFor("valmora"));
		expect(res.status).toBe(403);
		expect(await res.json()).toMatchObject({ reason: "alert names another company than its key" });
		expect(takeQueued()).toHaveLength(0);
	});

	it("puts an accepted alert on the queue with the tenant envelope: company from the key, a request id, the idempotency key", async () => {
		const v = await company("valmora");
		const res = await post(wazuh("valmora", 3), await keyFor("valmora"));
		expect(res.status).toBe(202);
		const [m] = takeQueued();
		expect(m).toMatchObject({ v: 1, orgId: v.orgId, alert: { org: "valmora", source: "wazuh" } });
		expect(m!.requestId).toMatch(/^[0-9a-f-]{36}$/);
		expect(m!.alertKey).toMatch(/^[0-9a-f]{64}$/);
	});
});

describe("the consumer files each alert once", () => {
	it("the same alert sent five times becomes one case", async () => {
		const v = await company("valmora");
		const key = await keyFor("valmora");
		for (let i = 0; i < 5; i++) expect((await post(wazuh("valmora", 10, "2027-03-09T09:41:00Z"), key)).status).toBe(202);
		const sent = takeQueued();
		expect(new Set(sent.map((m) => m.alertKey)).size).toBe(1);
		expect(new Set(sent.map((m) => m.requestId)).size).toBe(5);
		const r = await drain(sent);
		expect(r).toMatchObject({ filed: 1, duplicates: 4, acked: 5, retried: 0 });
		const rows = await neon(v.orgId, (sql) => sql`SELECT count(*)::int AS n FROM alerts WHERE alert_key = ${sent[0]!.alertKey}`);
		expect(rows[0]!.n).toBe(1);
	});

	it("a redelivered batch (at-least-once delivery) changes nothing", async () => {
		const key = await keyFor("valmora");
		await post(wazuh("valmora", 11, "2027-03-09T09:42:00Z"), key);
		const sent = takeQueued();
		expect((await drain(sent)).filed).toBe(1);
		expect(await drain(sent)).toMatchObject({ filed: 0, duplicates: 1, acked: 1 });
	});

	it("the same alert sent again under a new line number is still the same alert", async () => {
		const key = await keyFor("valmora");
		await post(wazuh("valmora", 12, "2027-03-09T09:43:00Z"), key);
		await post(wazuh("valmora", 9_999, "2027-03-09T09:43:00Z"), key);
		const [a, b] = takeQueued();
		expect(a!.alertKey).toBe(b!.alertKey);
		expect(await drain([a, b])).toMatchObject({ filed: 1, duplicates: 1 });
	});

	it("two different alerts in the same second are two cases", async () => {
		const key = await keyFor("valmora");
		await post(failedLogin("valmora", 1, "198.51.100.5"), key);
		await post(failedLogin("valmora", 1, "198.51.100.6"), key);
		expect((await drain(takeQueued())).filed).toBe(2);
	});

	it("files under the envelope's company only after checking it again: an unknown company is dropped, never filed", async () => {
		const key = await keyFor("valmora");
		await post(wazuh("valmora", 13, "2027-03-09T09:44:00Z"), key);
		const [m] = takeQueued();
		const forged = { ...m!, orgId: "no-such-company-0000" };
		expect(await drain([forged])).toMatchObject({ filed: 0, unknownCompany: 1, acked: 1 });
	});

	it("drops a message that does not have the envelope's shape, without retrying it", async () => {
		expect(await drain([{ hello: "world" }, "text", null])).toMatchObject({ invalid: 3, filed: 0, acked: 3 });
	});

	it("retries the messages when the database is down, and files them once when it is back", async () => {
		const key = await keyFor("valmora");
		await post(wazuh("valmora", 14, "2027-03-09T09:45:00Z"), key);
		const sent = takeQueued();
		const down = { ...e, NEON: { connectionString: "postgres://nobody:x@127.0.0.1:1/none" } as Hyperdrive };
		const { batch, delivery } = batchOf(sent);
		const r = await consume(batch, down, deskFor);
		expect(r.retried).toBe(1);
		expect(delivery).toEqual({ acked: 0, retried: 1 });
		const again = batchOf(sent, 2);
		expect((await consume(again.batch, e, deskFor)).filed).toBe(1);
		expect(again.delivery).toEqual({ acked: 1, retried: 0 });
	});

	it("is configured with a dead-letter queue after three failures", () => {
		expect(config).toMatch(/triggers\.queue\(\{[^}]*name: "sentinel-alerts"/);
		expect(config).toMatch(/deadLetterQueue: "sentinel-alerts-dlq"/);
		expect(config).toMatch(/maxRetries: 3\b/);
	});
});
