// The gate in front of /mcp. requireMcpAuth checks the access token's signature against Sentinel's own keys,
// its issuer, its audience (it must be issued for THIS server's /mcp, so a token meant for another server is
// refused: no confused deputy) and its expiry. Then Sentinel reads the company and role that the token
// carries (src/auth/auth.ts, customAccessTokenClaims). A token without both is refused. Nothing in the
// request body, the URL or a tool's arguments can change who the caller is.
import { env } from "cloudflare:workers";
import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "agents/mcp/server";
import type { JWTPayload } from "jose";
import { auth } from "../auth/auth.ts";
import { isRoleName } from "../auth/roles.ts";
import type { Caller } from "../tenant.ts";
import { createSentinelServer } from "./server.ts";

const neon = () => (env as unknown as { NEON: Hyperdrive }).NEON;

// Created once. Each request gets a fresh server, built for the caller that the gate verified.
const mcpHandler = createMcpHandler((ctx) => {
	const caller = ctx.authInfo?.extra?.["caller"] as Caller | undefined;
	if (!caller) throw new Error("no verified caller");
	return createSentinelServer(caller, neon());
});

export function callerFrom(claims: JWTPayload): Caller | undefined {
	const { sub, org_id, org_slug, role } = claims as Record<string, unknown>;
	if (typeof sub !== "string" || !sub) return undefined;
	if (typeof org_id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(org_id)) return undefined;
	if (typeof org_slug !== "string" || !org_slug) return undefined;
	if (!isRoleName(role)) return undefined;
	return { userId: sub, orgId: org_id, orgSlug: org_slug, role };
}

const noCompany = () =>
	new Response(JSON.stringify({ error: "forbidden", message: "This sign-in has no company in Sentinel. Ask your CISO to add you." }), {
		status: 403,
		headers: { "content-type": "application/json; charset=utf-8" },
	});

let gate: ((req: Request) => Promise<Response>) | undefined;

export function mcpGate(req: Request): Promise<Response> {
	gate ??= requireMcpAuth(
		auth(),
		async (request, claims) => {
			const caller = callerFrom(claims);
			if (!caller) {
				console.log(JSON.stringify({ mcp: "refused", reason: "token without company or role" }));
				return noCompany();
			}
			console.log(JSON.stringify({ mcp: "call", org: caller.orgSlug, role: caller.role, method: request.method }));
			return mcpHandler.fetch(request, {
				authInfo: {
					token: "verified",
					clientId: typeof claims["azp"] === "string" ? claims["azp"] : "unknown",
					scopes: typeof claims["scope"] === "string" ? claims["scope"].split(" ") : [],
					expiresAt: claims.exp,
					extra: { caller },
				},
			});
		},
		{ resource: `${(env as unknown as { BETTER_AUTH_URL: string }).BETTER_AUTH_URL}/mcp` },
	);
	return gate(req).then(sameRefusal);
}

// A refused token gets one answer whatever was wrong with it (expired, forged, for another server), so a caller
// learns nothing from the refusal. The challenge keeps only what MCP clients need: where to sign in.
async function sameRefusal(res: Response): Promise<Response> {
	if (res.status !== 401) return res;
	const challenge = res.headers.get("www-authenticate") ?? "";
	const metadata = /resource_metadata="[^"]*"/.exec(challenge)?.[0];
	const hadToken = /error="invalid_token"/.test(challenge);
	const header = ["Bearer", hadToken ? 'error="invalid_token",' : "", metadata ?? ""].filter(Boolean).join(" ");
	return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32001, message: "Sign in to Sentinel to use this server." }, id: null }), {
		status: 401,
		headers: { "content-type": "application/json; charset=utf-8", "www-authenticate": header },
	});
}
