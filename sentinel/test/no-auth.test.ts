// The attack in step 10: a caller who isn't signed in must get nothing at all, from tools/list or any tool.
import { describe, expect, it } from "vitest";
import { makeKey } from "../src/mcp/auth.ts";
import { callTool, now, rpc, TEST_SECRET, validKey } from "./mcp-helpers.ts";

const TOOLS: Array<[string, Record<string, unknown>]> = [
	["list_alerts", { limit: 5 }],
	["lookup_asset", { query: "mail" }],
	["explain_alert", { alertId: "A-1" }],
];

// Words that would mean data leaked: alert ids, hosts, asset names, addresses, tool names.
const LEAK = /A-\d|valmora|northwind|10\.6[68]\.|mail|dc1|hq-rtr|list_alerts|lookup_asset|explain_alert|severity/i;

async function badKeys(): Promise<Array<[string, string | undefined]>> {
	const expired = await makeKey(TEST_SECRET, "valmora", now() - 60);
	const otherSecret = await makeKey("a-different-secret-that-is-long-enough-0000", "valmora", now() + 3600);
	const good = await validKey();
	const tampered = good.replace("stk1.valmora.", "stk1.northwind-test.");
	return [
		["no key", undefined],
		["empty bearer", "Bearer "],
		["wrong key", "Bearer stk1.valmora.9999999999.not-the-signature"],
		["key signed with another secret", `Bearer ${otherSecret}`],
		["key changed to another company", `Bearer ${tampered}`],
		["expired key", `Bearer ${expired}`],
		["random text", "Bearer hello"],
		["Basic instead of Bearer", `Basic ${good}`],
	];
}

describe("/mcp refuses every caller who isn't signed in", async () => {
	const cases = await badKeys();

	for (const [label, auth] of cases) {
		it(`tools/list with ${label}: 401 and no data`, async () => {
			const r = await rpc("tools/list", {}, auth);
			expect(r.status).toBe(401);
			expect(r.text).not.toMatch(LEAK);
			expect(r.body).toEqual({ error: "unauthorized", message: "Sign in with a valid key." });
		});

		for (const [tool, args] of TOOLS) {
			it(`${tool} with ${label}: 401 and no data`, async () => {
				const r = await callTool(tool, args, auth);
				expect(r.status).toBe(401);
				expect(r.text).not.toMatch(LEAK);
			});
		}
	}

	it("every refusal looks the same, so a caller can't tell why it failed", async () => {
		const bodies = new Set<string>();
		for (const [, auth] of cases) bodies.add((await rpc("tools/list", {}, auth)).text);
		expect(bodies.size).toBe(1);
	});

	it("a key in ?key= is checked the same way as the header", async () => {
		const { exports } = await import("cloudflare:workers");
		const res = await exports.default.fetch("https://sentinel.test/mcp?key=stk1.valmora.9999999999.nope", {
			method: "POST",
			headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
		});
		expect(res.status).toBe(401);
	});

	it("a signed-in caller does get the three tools (so the refusals above are real)", async () => {
		const r = await rpc("tools/list", {}, `Bearer ${await validKey()}`);
		expect(r.status).toBe(200);
		const names = (r.body.result.tools as Array<{ name: string }>).map((t) => t.name).sort();
		expect(names).toEqual(["explain_alert", "list_alerts", "lookup_asset"]);
	});
});
