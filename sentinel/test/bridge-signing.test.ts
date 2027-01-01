// Step 14: the lab bridge (Go) signs, Sentinel (TypeScript) checks. Both run the same examples,
// lab/bridge/testdata/signing.json, so they can't drift apart by one byte.
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import examples from "../../lab/bridge/testdata/signing.json?raw";
import { checkBridge, signBridge } from "../src/ingest/bridge.ts";
import { keyFor, takeQueued } from "../tests/worker/helpers.ts";

type Example = { name: string; timestamp: string; id: string; body_base64: string; signature: string; valid: boolean };
const file = JSON.parse(examples) as { key: string; examples: Example[] };
const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

describe("bridge signing examples (same file as the Go tests)", () => {
	for (const e of file.examples) {
		it(`${e.name}: TypeScript agrees with Go`, async () => {
			const sig = await signBridge(file.key, e.timestamp, e.id, bytes(e.body_base64));
			expect(sig === e.signature).toBe(e.valid);
			const why = await checkBridge(file.key, { timestamp: e.timestamp, id: e.id, signature: e.signature }, bytes(e.body_base64), Number(e.timestamp));
			expect(why === undefined).toBe(e.valid);
		});
	}
	it("refuses an old or future timestamp, even with a good signature", async () => {
		const e = file.examples[0]!;
		const h = { timestamp: e.timestamp, id: e.id, signature: e.signature };
		expect(await checkBridge(file.key, h, bytes(e.body_base64), Number(e.timestamp) + 301)).toMatch(/too old/);
		expect(await checkBridge(file.key, h, bytes(e.body_base64), Number(e.timestamp) - 301)).toMatch(/too old/);
	});
});

const KEY = (env as unknown as { BRIDGE_SIGNING_KEY: string }).BRIDGE_SIGNING_KEY;
const body = JSON.stringify({
	org: "valmora", synthetic: true, source: "wazuh",
	event: { timestamp: "2027-01-01T10:00:05.123+0000", rule: { id: "100200", level: 8, description: "Network scan from one address (reconnaissance)", mitre: { id: ["T1046"] } }, agent: { name: "wazuh.manager" } },
});
async function bridgePost(payload: string, sign: (ts: string, id: string, b: Uint8Array) => Promise<string>, ip: string) {
	const ts = String(Math.floor(Date.now() / 1000));
	const id = "1767261605.1001";
	return exports.default.fetch("https://sentinel.test/ingest", {
		method: "POST",
		body: payload,
		headers: {
			"content-type": "application/json", "cf-connecting-ip": ip, authorization: `Bearer ${await keyFor("valmora")}`,
			"x-bridge-timestamp": ts, "x-bridge-id": id, "x-bridge-signature": await sign(ts, id, new TextEncoder().encode(payload)),
		},
	});
}

describe("POST /ingest from the bridge", () => {
	it("accepts a correctly signed finding and queues it", async () => {
		takeQueued();
		const res = await bridgePost(body, (ts, id, b) => signBridge(KEY, ts, id, b), "192.0.2.140");
		expect(res.status).toBe(202);
		expect(takeQueued()).toHaveLength(1);
	});
	it("refuses a finding changed after signing, and files nothing", async () => {
		takeQueued();
		const res = await bridgePost(body.replace('"level":8', '"level":1'), (ts, id) => signBridge(KEY, ts, id, new TextEncoder().encode(body)), "192.0.2.141");
		expect(res.status).toBe(401);
		expect(await res.json()).toMatchObject({ reason: "bridge signature does not match" });
		expect(takeQueued()).toHaveLength(0);
	});
	it("refuses a signature made with another key", async () => {
		const res = await bridgePost(body, (ts, id, b) => signBridge("not-the-bridge-key-0123456789abcdef", ts, id, b), "192.0.2.142");
		expect(res.status).toBe(401);
	});
});
