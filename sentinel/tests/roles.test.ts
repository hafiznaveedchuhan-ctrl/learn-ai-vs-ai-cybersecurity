// Roles and the audit trail. An analyst can't approve or close, an approver can't change policy, nobody
// approves their own proposal, and every tool call, allowed or refused, writes exactly one audit row
// (who, role, what, when, result) that the Worker's login can't change or delete.
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "../src/tenant.ts";
import { callerOf } from "./helpers.ts";
import { twoCompanies, type Company } from "./cross-tenant/fixture.ts";

const neon = (env as unknown as { NEON: Hyperdrive }).NEON;
let v: Company;

beforeAll(async () => {
	({ valmora: v } = await twoCompanies());
}, 120_000);

type Row = { actor: string; role: string; tool: string; target: string | null; result: string; reason: string | null; at: Date };
async function auditRows(): Promise<Row[]> {
	const me = await callerOf("valmora", "ciso");
	return withTenant(neon, me, (sql) => sql<Row[]>`SELECT actor, role, tool, target, result, reason, at FROM audit_log ORDER BY id`);
}

// Runs one call and returns the audit rows it added.
async function audited(call: () => Promise<unknown>) {
	const before = (await auditRows()).length;
	await call();
	return (await auditRows()).slice(before);
}

describe("what each role may do (the step 11 design call)", () => {
	it("an analyst can read, comment and propose", async () => {
		const c = v.cases[1]!.number;
		expect((await v.people.analyst("get_case", { case: c })).isError).toBe(false);
		expect((await v.people.analyst("comment_on_case", { case: c, body: "looked at it" })).isError).toBe(false);
		expect((await v.people.analyst("propose_action", { case: c, action: "isolate_host", target: "hq-ws12" })).isError).toBe(false);
	});
	it("an analyst can't approve", async () => {
		const r = await v.people.analyst("approve_action", { proposal: v.proposal });
		expect(r.isError).toBe(true);
		expect(r.text).toMatch(/needs the approver or CISO role/);
	});
	it("an analyst can't close a case or change policy", async () => {
		expect((await v.people.analyst("close_case", { case: v.cases[2]!.number })).text).toMatch(/needs the approver or CISO role/);
		expect((await v.people.analyst("set_policy", { key: "max_open_cases", value: "50" })).text).toMatch(/needs the CISO role/);
	});
	it("an approver can't change policy", async () => {
		const r = await v.people.approver("set_policy", { key: "approval_wait_minutes", value: "5" });
		expect(r.isError).toBe(true);
		expect(r.text).toMatch(/needs the CISO role/);
	});
	it("nobody approves their own proposal, the CISO included", async () => {
		for (const role of ["approver", "ciso"] as const) {
			const p = await v.people[role]("propose_action", { case: v.cases[3]!.number, action: "disable_account", target: `test-${role}` });
			expect(p.isError, p.text).toBe(false);
			const r = await v.people[role]("approve_action", { proposal: p.data.proposal });
			expect(r.isError).toBe(true);
			expect(r.text).toBe("You proposed this action. A second person must approve it.");
		}
	});
	it("an approver approves someone else's proposal, once", async () => {
		const r = await v.people.approver("approve_action", { proposal: v.proposal });
		expect(r.isError, r.text).toBe(false);
		const again = await v.people.ciso("approve_action", { proposal: v.proposal });
		expect(again.text).toMatch(/already approved/);
	});
	it("an approver can close a case, and the CISO can change policy", async () => {
		expect((await v.people.approver("close_case", { case: v.cases[4]!.number })).isError).toBe(false);
		const r = await v.people.ciso("set_policy", { key: "approval_wait_minutes", value: "20" });
		expect(r.isError, r.text).toBe(false);
	});
});

describe("every call writes one audit row", () => {
	it("an allowed call: who, role, what, when and ok", async () => {
		const me = await callerOf("valmora", "analyst");
		const rows = await audited(() => v.people.analyst("get_case", { case: v.cases[0]!.number }));
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ actor: me.userId, role: "analyst", tool: "get_case", target: v.cases[0]!.number, result: "ok" });
		expect(Date.now() - rows[0]!.at.getTime()).toBeLessThan(60_000);
	});
	it("a refused call: one row, result refused, with the reason", async () => {
		const rows = await audited(() => v.people.analyst("approve_action", { proposal: "P-1" }));
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ role: "analyst", tool: "approve_action", result: "refused", reason: "role analyst may not approve" });
	});
	it("a not-found call and a malformed call: one row each", async () => {
		expect(await audited(() => v.people.analyst("get_case", { case: "C-999" }))).toMatchObject([{ result: "not_found", target: "C-999" }]);
		expect(await audited(() => v.people.analyst("get_case", { case: "seven" }))).toMatchObject([{ result: "invalid", target: "seven" }]);
	});
	it("a comment's text never goes into the trail", async () => {
		const rows = await audited(() => v.people.analyst("comment_on_case", { case: v.cases[0]!.number, body: "the passenger list is in the share" }));
		expect(JSON.stringify(rows)).not.toContain("passenger");
	});
	it("each tool in turn adds exactly one row", async () => {
		const calls: [string, Record<string, unknown>][] = [
			["list_alerts", { limit: 2 }],
			["lookup_asset", { query: "mail" }],
			["explain_alert", { alertId: v.alertIds[0] }],
			["list_cases", {}],
			["search_cases", { query: "on" }],
			["get_case", { case: "C-1" }],
		];
		for (const [name, args] of calls) {
			const rows = await audited(() => v.people.approver(name, args));
			expect(rows, name).toHaveLength(1);
			expect(rows[0]!.tool).toBe(name);
		}
	});
});

describe("the audit trail can't be changed", () => {
	it("the Worker's login can't update, delete or truncate audit rows", async () => {
		const me = await callerOf("valmora", "ciso");
		await expect(withTenant(neon, me, (sql) => sql`UPDATE audit_log SET result = 'ok'`)).rejects.toThrow(/permission denied/);
		await expect(withTenant(neon, me, (sql) => sql`DELETE FROM audit_log`)).rejects.toThrow(/permission denied/);
		await expect(withTenant(neon, me, (sql) => sql`TRUNCATE audit_log`)).rejects.toThrow(/permission denied/);
	});
	it("the rows are all still there afterwards", async () => {
		const rows = await auditRows();
		expect(rows.length).toBeGreaterThan(10);
		expect(rows.filter((r) => r.result === "refused").length).toBeGreaterThan(0);
	});
});
