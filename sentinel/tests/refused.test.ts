// Step 10's attack, kept for every later step: a caller who isn't signed in gets nothing at all, from
// tools/list or any tool, and every refusal looks the same.
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { auth } from "../src/auth/auth.ts";
import { HOST, rpc, tokenFor } from "./helpers.ts";

const TOOLS: Array<[string, Record<string, unknown>]> = [
	["list_alerts", { limit: 5 }],
	["lookup_asset", { query: "mail" }],
	["explain_alert", { alertId: "A-1" }],
	["list_cases", {}],
	["get_case", { case: "C-1" }],
	["approve_action", { proposal: "P-1" }],
];
// Words that would mean data leaked: ids, hosts, company names, addresses, tool names.
const LEAK = /A-\d|C-\d|valmora|northwind|10\.6[68]\.|dc1|hq-rtr|list_alerts|list_cases|severity/i;

async function signed(claims: Record<string, unknown>) {
	const { signJWT } = await import("better-auth/plugins/jwt");
	const ctx = await auth().$context;
	return signJWT({ context: ctx } as never, { payload: { sub: "u", azp: "c", iss: `${HOST}/api/auth`, aud: `${HOST}/mcp`, ...claims } });
}

async function badTokens(): Promise<Array<[string, string | undefined]>> {
	const good = await tokenFor("valmora", "analyst");
	const [h, , s] = good.split(".");
	return [
		["no token", undefined],
		["random text", "hello"],
		["a token with its payload swapped", `${h}.${btoa('{"sub":"u","org_id":"x","org_slug":"valmora","role":"ciso"}').replace(/=+$/, "")}.${s}`],
		["an expired token", await signed({ org_id: "x", org_slug: "valmora", role: "ciso", exp: Math.floor(Date.now() / 1000) - 60 })],
		["a token from another issuer", await signed({ org_id: "x", org_slug: "valmora", role: "ciso", iss: "https://signin.example", exp: Math.floor(Date.now() / 1000) + 600 })],
	];
}

describe("/mcp refuses every caller who isn't signed in", async () => {
	const cases = await badTokens();
	for (const [label, token] of cases) {
		it(`tools/list with ${label}: 401 and no data`, async () => {
			const r = await rpc("tools/list", {}, token);
			expect(r.status).toBe(401);
			expect(r.text).not.toMatch(LEAK);
		});
		for (const [tool, args] of TOOLS) {
			it(`${tool} with ${label}: 401 and no data`, async () => {
				const r = await rpc("tools/call", { name: tool, arguments: args }, token);
				expect(r.status).toBe(401);
				expect(r.text).not.toMatch(LEAK);
			});
		}
	}

	it("every refusal looks the same, so a caller can't tell why it failed", async () => {
		const bodies = new Set<string>();
		for (const [, token] of cases) {
			const r = await rpc("tools/list", {}, token);
			bodies.add(`${r.status} ${r.text} ${r.headers.get("www-authenticate")?.replace(/error_description="[^"]*"/, "")}`);
		}
		// Only "no token" and "a bad token" differ, as RFC 6750 asks; the reason is never given.
		expect(bodies.size).toBe(2);
		for (const b of bodies) expect(b).not.toMatch(/expired|payload|invalid access|issuer|signature/i);
	});

	it("a token in the URL is not accepted", async () => {
		const good = await tokenFor("valmora", "analyst");
		const res = await exports.default.fetch(`${HOST}/mcp?access_token=${good}`, {
			method: "POST",
			headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
		});
		expect(res.status).toBe(401);
	});

	it("a signed token with a company but a made-up role is refused", async () => {
		const t = await signed({ org_id: "x", org_slug: "valmora", role: "owner", exp: Math.floor(Date.now() / 1000) + 600 });
		expect((await rpc("tools/list", {}, t)).status).toBe(403);
	});

	it("a browser page from another site can't call /mcp", async () => {
		const r = await exports.default.fetch(`${HOST}/mcp`, { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: "{}" });
		expect(r.status).toBe(403);
	});

	it("the bindings this needs are present (so the refusals above are real)", () => {
		expect((env as unknown as { NEON?: unknown }).NEON).toBeTruthy();
	});
});
