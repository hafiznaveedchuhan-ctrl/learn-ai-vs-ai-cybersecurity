// Cross-tenant suite, part 2: straight at the database, as the Worker's own login (sentinel_worker), with no
// tool in the way. This is the second wall: even a buggy tool that forgot a filter can't cross companies.
import { env } from "cloudflare:workers";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "../../src/tenant.ts";
import { callerOf } from "../helpers.ts";
import { twoCompanies } from "./fixture.ts";

const neon = (env as unknown as { NEON: Hyperdrive }).NEON;
const TABLES = ["cases", "evidence", "case_comments", "proposals", "policies", "audit_log", "alerts"] as const;

let raw: postgres.Sql;
let valmora: Awaited<ReturnType<typeof callerOf>>;
let northwind: Awaited<ReturnType<typeof callerOf>>;
let valmoraCaseId: string;

beforeAll(async () => {
	await twoCompanies();
	valmora = await callerOf("valmora", "approver");
	northwind = await callerOf("northwind-test", "approver");
	valmoraCaseId = await withTenant(neon, valmora, async (sql) => (await sql<{ id: string }[]>`SELECT id FROM cases WHERE number = 4`)[0]!.id);
	raw = postgres(neon.connectionString, { max: 1, fetch_types: false, prepare: false });
}, 120_000);
afterAll(() => raw.end({ timeout: 2 }));

describe("the Worker's own login", () => {
	it("is neither superuser nor BYPASSRLS, and can't become one", async () => {
		const [r] = await raw`SELECT current_user AS me, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`;
		expect(r).toMatchObject({ me: "sentinel_worker", rolsuper: false, rolbypassrls: false });
		const [m] = await raw`SELECT count(*)::int AS n FROM pg_roles r WHERE (r.rolsuper OR r.rolbypassrls) AND pg_has_role(current_user, r.oid, 'MEMBER')`;
		expect(m!["n"]).toBe(0);
	});
	it("can't switch row-level security off", async () => {
		await expect(raw`ALTER TABLE cases NO FORCE ROW LEVEL SECURITY`).rejects.toThrow(/must be owner/);
		await expect(raw`ALTER TABLE cases DISABLE ROW LEVEL SECURITY`).rejects.toThrow(/must be owner/);
	});
	it.each(TABLES)("%s has row-level security enabled and forced", async (t) => {
		const [r] = await raw`SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = ${t}`;
		expect(r).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
	});
});

describe("with no company set, nothing at all", () => {
	it.each(TABLES)("%s shows 0 rows", async (t) => {
		const [r] = await raw.unsafe(`SELECT count(*)::int AS n FROM ${t}`);
		expect(r!["n"]).toBe(0);
	});
	it("an insert without a company is refused", async () => {
		await expect(raw`INSERT INTO policies (org_id, key, value, changed_by) VALUES ('anything', 'max_open_cases', '5', 'x')`).rejects.toThrow(/row-level security/);
	});
});

describe("set to Northwind Test, Valmora's rows are out of reach", () => {
	it("can't read a Valmora case even by its internal id", async () => {
		const rows = await withTenant(neon, northwind, (sql) => sql`SELECT * FROM cases WHERE id = ${valmoraCaseId}`);
		expect(rows.length).toBe(0);
	});
	it("can't count Valmora's cases", async () => {
		const [own] = await withTenant(neon, northwind, (sql) => sql`SELECT count(*)::int AS n, count(DISTINCT org_id)::int AS orgs FROM cases`);
		expect(own).toEqual({ n: 3, orgs: 1 });
	});
	it("can't update or close a Valmora case", async () => {
		const r = await withTenant(neon, northwind, (sql) => sql`UPDATE cases SET status = 'closed' WHERE id = ${valmoraCaseId}`);
		expect(r.count).toBe(0);
		const [still] = await withTenant(neon, valmora, (sql) => sql`SELECT status FROM cases WHERE id = ${valmoraCaseId}`);
		expect(still!["status"]).toBe("open");
	});
	it("can't write a row in Valmora's name", async () => {
		await expect(
			withTenant(neon, northwind, (sql) => sql`INSERT INTO policies (org_id, key, value, changed_by) VALUES (${valmora.orgId}, 'max_open_cases', '1', ${northwind.userId})`),
		).rejects.toThrow(/row-level security/);
	});
	it("can't move one of its own cases over to Valmora", async () => {
		await expect(withTenant(neon, northwind, (sql) => sql`UPDATE cases SET org_id = ${valmora.orgId} WHERE number = 1`)).rejects.toThrow(/row-level security/);
	});
	it("can't file an alert onto a Valmora case, even knowing its id (step 12)", async () => {
		await expect(
			withTenant(neon, northwind, (sql) => sql`
				INSERT INTO alerts (org_id, alert_key, request_id, source, asset, title, severity, seen_at, case_id)
				VALUES (${northwind.orgId}, ${"f".repeat(64)}, 'x', 'wazuh', 'files', 'x', 1, now(), ${valmoraCaseId})`),
		).rejects.toThrow(/foreign key/);
	});
	it("can't hang a comment on a Valmora case, even knowing its id", async () => {
		await expect(
			withTenant(neon, northwind, (sql) => sql`INSERT INTO case_comments (org_id, case_id, author, body) VALUES (${northwind.orgId}, ${valmoraCaseId}, ${northwind.userId}, 'x')`),
		).rejects.toThrow(/foreign key/);
	});
});

describe("a reused connection never carries a company into the next request", () => {
	it("set_config(..., true) ends with the transaction", async () => {
		const one = postgres(neon.connectionString, { max: 1, fetch_types: false, prepare: false });
		try {
			const inside = await one.begin(async (tx) => {
				await tx`SELECT set_config('app.tenant_id', ${valmora.orgId}, true)`;
				return (await tx`SELECT count(*)::int AS n FROM cases`)[0]!["n"];
			});
			expect(inside).toBe(5);
			// The next request on the same connection forgot to set a company: it sees nothing, not Valmora's cases.
			const [after] = await one`SELECT count(*)::int AS n FROM cases`;
			expect(after!["n"]).toBe(0);
		} finally {
			await one.end({ timeout: 2 });
		}
	});
});
