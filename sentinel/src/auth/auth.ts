// Sign-in for Sentinel: Better Auth, with its data in D1 (AUTH_DB) and nothing else there.
// People belong to a company (an organization) with one of three roles. Sentinel's MCP server is an OAuth
// protected resource: Claude, ChatGPT or MCP Inspector sends the person through /sign-in and gets a short-lived
// access token, bound to /mcp, that carries the person's company and role. See src/mcp/gate.ts for the check.
import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { ac, isRoleName, roles } from "./roles.ts";

type AuthEnv = { AUTH_DB: D1Database; BETTER_AUTH_SECRET?: string; BETTER_AUTH_URL?: string };

export const ACCESS_TOKEN_SECONDS = 60 * 60;

// The claims Sentinel adds to an access token. The company and role come from the membership table at the
// moment the token is issued, for the company the person picked when they signed in (the consent's reference).
export type CompanyClaims = { org_id: string; org_slug: string; role: string };

export function createAuth(e: AuthEnv) {
	const baseURL = e.BETTER_AUTH_URL;
	if (!baseURL) throw new Error("BETTER_AUTH_URL is not set");
	if (!e.BETTER_AUTH_SECRET || e.BETTER_AUTH_SECRET.length < 32) throw new Error("BETTER_AUTH_SECRET is not set");
	const db = e.AUTH_DB;

	async function membership(userId: string, orgId: string): Promise<CompanyClaims | undefined> {
		const row = await db
			.prepare("SELECT m.role AS role, o.slug AS slug FROM member m JOIN organization o ON o.id = m.organizationId WHERE m.userId = ? AND m.organizationId = ?")
			.bind(userId, orgId)
			.first<{ role: string; slug: string }>();
		if (!row || !isRoleName(row.role)) return undefined;
		return { org_id: orgId, org_slug: row.slug, role: row.role };
	}

	return betterAuth({
		appName: "Sentinel",
		baseURL,
		secret: e.BETTER_AUTH_SECRET,
		database: db,
		// Accounts are made by a company's CISO, never by signing up on the page.
		emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
		trustedOrigins: [new URL(baseURL).origin],
		advanced: { useSecureCookies: baseURL.startsWith("https://") },
		databaseHooks: {
			session: {
				create: {
					// A person in exactly one company signs in straight into it; anyone else picks on /select-company.
					before: async (session) => {
						const { results } = await db.prepare("SELECT organizationId FROM member WHERE userId = ? LIMIT 2").bind(session.userId).all<{ organizationId: string }>();
						const only = results.length === 1 ? results[0]!.organizationId : null;
						return { data: { ...session, activeOrganizationId: only } };
					},
				},
			},
		},
		plugins: [
			organization({ ac, roles, creatorRole: "ciso", allowUserToCreateOrganization: false }),
			jwt(),
			mcp({
				loginPage: "/sign-in",
				consentPage: "/consent",
				resource: `${baseURL}/mcp`,
				accessTokenExpiresIn: ACCESS_TOKEN_SECONDS,
				scopes: ["openid", "profile", "email", "offline_access", "sentinel"],
				// Claude and ChatGPT register themselves (RFC 7591). A registered client still gets nothing until a person signs in.
				allowDynamicClientRegistration: true,
				allowUnauthenticatedClientRegistration: true,
				postLogin: {
					page: "/select-company",
					shouldRedirect: ({ session }) => !session["activeOrganizationId"],
					consentReferenceId: ({ session }) => {
						const org = session["activeOrganizationId"];
						if (typeof org !== "string" || !org) throw new Error("no company picked");
						return org;
					},
				},
				customAccessTokenClaims: async ({ user, referenceId }) => {
					if (!user || !referenceId) return {};
					// No membership, no company claim: the MCP gate then refuses the token.
					return (await membership(user.id, referenceId)) ?? {};
				},
			}),
		],
	});
}

export type Auth = ReturnType<typeof createAuth>;

let cached: Auth | undefined;
// One instance per isolate, built from the Worker's own bindings.
export function auth(): Auth {
	cached ??= createAuth(env as unknown as AuthEnv);
	return cached;
}
