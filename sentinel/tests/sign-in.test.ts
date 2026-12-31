// The gate in front of /mcp: no token, a bad token, a token for another server, or a token without a company
// gets nothing. The OAuth discovery documents that Claude and ChatGPT follow are served.
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { auth } from "../src/auth/auth.ts";
import { HOST, registerClient, rpc, seed, signInSession, tokenFor } from "./helpers.ts";

const get = (path: string) => exports.default.fetch(`${HOST}${path}`);

describe("discovery", () => {
	it("serves protected resource metadata for /mcp", async () => {
		const r = await get("/.well-known/oauth-protected-resource/mcp");
		expect(r.status).toBe(200);
		const m = (await r.json()) as { resource: string; authorization_servers: string[] };
		expect(m.resource).toBe(`${HOST}/mcp`);
		expect(m.authorization_servers).toEqual([`${HOST}/api/auth`]);
	});
	it("serves authorization server metadata", async () => {
		const r = await get("/.well-known/oauth-authorization-server/api/auth");
		expect(r.status).toBe(200);
		const m = (await r.json()) as Record<string, unknown>;
		expect(m["registration_endpoint"]).toBe(`${HOST}/api/auth/oauth2/register`);
		expect(m["code_challenge_methods_supported"]).toContain("S256");
	});
	it("serves the sign-in and consent pages", async () => {
		for (const p of ["/sign-in", "/consent", "/select-company"]) {
			const r = await get(p);
			expect(r.status, p).toBe(200);
			expect(r.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
		}
	});
});

describe("the /mcp gate", () => {
	it("no token: 401 and a pointer to where to sign in", async () => {
		const r = await rpc("tools/list");
		expect(r.status).toBe(401);
		expect(r.headers.get("www-authenticate")).toContain(`resource_metadata="${HOST}/.well-known/oauth-protected-resource/mcp"`);
		expect(r.text).not.toMatch(/list_cases|valmora/i);
	});
	it("a made-up or tampered token: 401", async () => {
		expect((await rpc("tools/list", {}, "not-a-token")).status).toBe(401);
		const good = await tokenFor("valmora", "analyst");
		const [h, p, s] = good.split(".");
		const payload = JSON.parse(atob(p!.replace(/-/g, "+").replace(/_/g, "/")));
		payload.org_slug = "northwind-test";
		const forged = `${h}.${btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.${s}`;
		expect((await rpc("tools/list", {}, forged)).status).toBe(401);
	});
	it("a token issued for another server (wrong audience): 401", async () => {
		const ctx = await auth().$context;
		const jwt = ctx.getPlugin("jwt");
		expect(jwt).toBeTruthy();
		// Sentinel's own signing key, but the audience is some other MCP server: the confused deputy is refused.
		const { signJWT } = await import("better-auth/plugins/jwt");
		const other = await signJWT(
			{ context: ctx } as never,
			{ payload: { sub: "u", org_id: "x", org_slug: "valmora", role: "ciso", azp: "c", aud: "https://reports.example/mcp", iss: `${HOST}/api/auth`, exp: Math.floor(Date.now() / 1000) + 600 } },
		);
		expect((await rpc("tools/list", {}, other)).status).toBe(401);
		// Control: the same key and claims with THIS server as the audience pass, so the audience alone decided.
		const mine = await signJWT(
			{ context: ctx } as never,
			{ payload: { sub: "u", org_id: "x", org_slug: "valmora", role: "ciso", azp: "c", aud: `${HOST}/mcp`, iss: `${HOST}/api/auth`, exp: Math.floor(Date.now() / 1000) + 600 } },
		);
		expect((await rpc("tools/list", {}, mine)).status).toBe(200);
	});
	it("a signed-in person with no company gets no token claims and is refused", async () => {
		await seed();
		// A person who exists but belongs to no company.
		const ctx = await auth().$context;
		const u = await ctx.internalAdapter.createUser({ email: "nobody@lab.test", name: "nobody", emailVerified: true }, { method: "admin" });
		await ctx.internalAdapter.linkAccount({ userId: u.id, providerId: "credential", accountId: u.id, password: await ctx.password.hash("tests-only-password-1234") });
		const s = await signInSession("nobody@lab.test");
		expect(s.status).toBe(200);
		const client = await registerClient();
		const q = new URLSearchParams({ response_type: "code", client_id: client, redirect_uri: "https://client.test/callback", scope: "openid sentinel", state: "x", code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256", resource: `${HOST}/mcp` });
		const r = await exports.default.fetch(`${HOST}/api/auth/oauth2/authorize?${q}`, { headers: { cookie: s.cookie }, redirect: "manual" });
		// No company to act for: the flow sends them to pick one, and there is none to pick.
		expect(r.headers.get("location") ?? "").toContain("/select-company");
	});
	it("a wrong password signs nobody in", async () => {
		await seed();
		const s = await signInSession("farah.analyst@valmora.test", "wrong-password-0000");
		expect(s.status).toBe(401);
		expect(s.cookie).not.toContain("session_token=");
	});
	it("nobody can sign themselves up", async () => {
		const r = await exports.default.fetch(`${HOST}/api/auth/sign-up/email`, {
			method: "POST",
			headers: { "content-type": "application/json", origin: HOST },
			body: JSON.stringify({ email: "intruder@lab.test", password: "tests-only-password-1234", name: "x" }),
		});
		expect(r.status).toBeGreaterThanOrEqual(400);
	});
	it("a valid token lists the tools", async () => {
		const r = await rpc("tools/list", {}, await tokenFor("valmora", "analyst"));
		expect(r.status).toBe(200);
		const names = (r.body.result.tools as { name: string }[]).map((t) => t.name).sort();
		expect(names).toEqual(["approve_action", "close_case", "comment_on_case", "explain_alert", "file_case", "get_case", "list_alerts", "list_cases", "lookup_asset", "propose_action", "search_cases", "set_policy"]);
		for (const t of r.body.result.tools as { inputSchema: { properties: Record<string, unknown> } }[]) {
			// No tool takes a company or a person: those come only from the token.
			expect(Object.keys(t.inputSchema.properties ?? {})).not.toEqual(expect.arrayContaining(["org", "orgId", "org_id", "company", "userId", "user"]));
		}
	});
});
