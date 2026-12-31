// Test helpers: the two synthetic companies, a real OAuth sign-in for each person, and MCP calls with the token.
// Everything goes through the Worker's own fetch handler, exactly as Claude or ChatGPT would reach it.
import { exports } from "cloudflare:workers";
import { auth } from "../src/auth/auth.ts";

export const HOST = "https://sentinel.test";
const REDIRECT = "https://client.test/callback";
const PASSWORD = "tests-only-password-1234";

// Synthetic people only. The names and addresses are made up for the lab.
export const COMPANIES = {
	valmora: { name: "Valmora Bank (lab)", people: { analyst: "farah.analyst@valmora.test", approver: "omar.approver@valmora.test", ciso: "farah.ciso@valmora.test" } },
	"northwind-test": { name: "Northwind Test", people: { analyst: "nia.analyst@northwind.test", approver: "ben.approver@northwind.test", ciso: "lee.ciso@northwind.test" } },
} as const;
export type Slug = keyof typeof COMPANIES;
export type Role = "analyst" | "approver" | "ciso";

let seeded: Promise<void> | undefined;

// Makes both companies and their three people in D1, the way a CISO would, once per test run.
export function seed(): Promise<void> {
	seeded ??= (async () => {
		const ctx = await auth().$context;
		for (const [slug, c] of Object.entries(COMPANIES)) {
			const existing = await ctx.adapter.findOne<{ id: string }>({ model: "organization", where: [{ field: "slug", value: slug }] });
			if (existing) continue;
			const org = await ctx.adapter.create<{ id: string }>({ model: "organization", data: { name: c.name, slug, createdAt: new Date() } });
			for (const [role, email] of Object.entries(c.people)) {
				const user = await ctx.internalAdapter.createUser({ email, name: email.split("@")[0]!, emailVerified: true }, { method: "admin" });
				await ctx.internalAdapter.linkAccount({ userId: user.id, providerId: "credential", accountId: user.id, password: await ctx.password.hash(PASSWORD) });
				await ctx.adapter.create({ model: "member", data: { organizationId: org.id, userId: user.id, role, createdAt: new Date() } });
			}
		}
	})();
	return seeded;
}

const call = (path: string, init: RequestInit = {}) => exports.default.fetch(`${HOST}${path}`, { redirect: "manual", ...init });

function cookieFrom(res: Response): string {
	return res.headers
		.getSetCookie()
		.map((c) => c.split(";")[0])
		.join("; ");
}

const b64url = (bytes: ArrayBuffer | Uint8Array) =>
	btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

let clientId: Promise<string> | undefined;
// A public client, registered the way Claude or ChatGPT registers itself (RFC 7591, no secret).
export function registerClient(): Promise<string> {
	clientId ??= (async () => {
		const res = await call("/api/auth/oauth2/register", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ client_name: "cross-tenant tests", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code"], response_types: ["code"] }),
		});
		const body = (await res.json()) as { client_id?: string };
		if (!body.client_id) throw new Error(`register failed: ${res.status} ${JSON.stringify(body)}`);
		return body.client_id;
	})();
	return clientId;
}

export async function signInSession(email: string, password = PASSWORD): Promise<{ status: number; cookie: string }> {
	const res = await call("/api/auth/sign-in/email", {
		method: "POST",
		headers: { "content-type": "application/json", origin: HOST },
		body: JSON.stringify({ email, password }),
	});
	return { status: res.status, cookie: cookieFrom(res) };
}

const tokens = new Map<string, Promise<string>>();

// The full OAuth 2.1 authorization-code flow with PKCE, for one person: sign in, authorize, consent, token.
export function tokenFor(slug: Slug, role: Role): Promise<string> {
	const email = COMPANIES[slug].people[role];
	let t = tokens.get(email);
	if (!t) {
		t = (async () => {
			await seed();
			const client = await registerClient();
			const { cookie } = await signInSession(email);
			if (!cookie) throw new Error(`sign-in failed for ${email}`);
			const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
			const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
			const q = new URLSearchParams({
				response_type: "code",
				client_id: client,
				redirect_uri: REDIRECT,
				scope: "openid sentinel",
				state: "s1",
				code_challenge: challenge,
				code_challenge_method: "S256",
				resource: `${HOST}/mcp`,
			});
			let res = await call(`/api/auth/oauth2/authorize?${q}`, { headers: { cookie } });
			let location = res.headers.get("location") ?? "";
			if (location.includes("/consent")) {
				res = await call("/api/auth/oauth2/consent", {
					method: "POST",
					headers: { "content-type": "application/json", cookie, origin: HOST },
					body: JSON.stringify({ accept: true, oauth_query: new URL(location, HOST).search.slice(1) }),
				});
				location = ((await res.json()) as { url?: string }).url ?? "";
			}
			const code = new URL(location, HOST).searchParams.get("code");
			if (!code) throw new Error(`no code for ${email}: ${res.status} ${location}`);
			const tok = await call("/api/auth/oauth2/token", {
				method: "POST",
				headers: { "content-type": "application/x-www-form-urlencoded" },
				body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: client, code_verifier: verifier, resource: `${HOST}/mcp` }),
			});
			const body = (await tok.json()) as { access_token?: string };
			if (!body.access_token) throw new Error(`no token for ${email}: ${tok.status} ${JSON.stringify(body)}`);
			return body.access_token;
		})();
		tokens.set(email, t);
	}
	return t;
}

let nextId = 1;
export async function rpc(method: string, params: Record<string, unknown> = {}, token?: string) {
	const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" };
	if (token) headers["authorization"] = `Bearer ${token}`;
	const res = await call("/mcp", { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }) });
	const text = await res.text();
	return { status: res.status, headers: res.headers, text, body: parse(text) };
}

function parse(text: string): any {
	const t = text.trim();
	if (!t) return undefined;
	if (t.startsWith("{")) return JSON.parse(t);
	const data = t.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
	return data ? JSON.parse(data) : undefined;
}

export type ToolAnswer = { isError: boolean; text: string; data: any; status: number };
export async function tool(token: string, name: string, args: Record<string, unknown> = {}): Promise<ToolAnswer> {
	const r = await rpc("tools/call", { name, arguments: args }, token);
	const result = r.body?.result;
	return { status: r.status, isError: !!result?.isError, text: result?.content?.[0]?.text ?? JSON.stringify(r.body?.error ?? r.text), data: result?.structuredContent };
}

export const as = async (slug: Slug, role: Role) => {
	const token = await tokenFor(slug, role);
	return (name: string, args: Record<string, unknown> = {}) => tool(token, name, args);
};

// The caller a person's token proves, read from the token itself (for tests that look straight into the database).
export async function callerOf(slug: Slug, role: Role) {
	const t = await tokenFor(slug, role);
	const p = JSON.parse(atob(t.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/"))) as Record<string, string>;
	return { userId: p["sub"]!, orgId: p["org_id"]!, orgSlug: p["org_slug"]!, role: p["role"]! };
}
