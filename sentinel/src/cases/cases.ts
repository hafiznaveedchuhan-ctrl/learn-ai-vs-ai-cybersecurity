// Cases, comments, proposed actions and company policy. Every function here receives a TenantSql: a transaction
// that src/tenant.ts has already scoped to the caller's company. None of them takes a company id, so none of them
// can be asked for another company's rows; row-level security in Neon is the second wall behind that.
import type { Caller, TenantSql } from "../tenant.ts";

export type Outcome<T> =
	| { ok: true; data: T }
	| { ok: false; result: "refused" | "not_found" | "invalid"; message: string };

const ok = <T>(data: T): Outcome<T> => ({ ok: true, data });
const notFound = (what: string): Outcome<never> => ({ ok: false, result: "not_found", message: `No ${what} in your company.` });
const refused = (message: string): Outcome<never> => ({ ok: false, result: "refused", message });

export const SEVERITIES = ["low", "medium", "high", "critical"] as const;
export const ACTIONS = ["block_address", "isolate_host", "disable_account"] as const;
export const POLICY_KEYS = ["approval_wait_minutes", "max_open_cases"] as const;

export type CaseRow = { number: string; title: string; severity: string; status: string; openedAt: string };

const caseNo = (n: number) => `C-${n}`;
const proposalNo = (n: number) => `P-${n}`;
const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

// "C-12" or "12" -> 12. Anything else is not a case number.
export function parseCaseNumber(s: string): number | undefined {
	const m = /^(?:C-)?(\d{1,6})$/i.exec(s.trim());
	return m ? Number(m[1]) : undefined;
}
export function parseProposalNumber(s: string): number | undefined {
	const m = /^(?:P-)?(\d{1,6})$/i.exec(s.trim());
	return m ? Number(m[1]) : undefined;
}

const toRow = (r: { number: number; title: string; severity: string; status: string; opened_at: Date }): CaseRow => ({
	number: caseNo(r.number),
	title: r.title,
	severity: r.severity,
	status: r.status,
	openedAt: iso(r.opened_at)!,
});

export async function listCases(sql: TenantSql, opts: { status?: "open" | "closed"; limit: number }) {
	const status = opts.status ?? null;
	const rows = await sql<{ number: number; title: string; severity: string; status: string; opened_at: Date }[]>`
		SELECT number, title, severity, status, opened_at FROM cases
		WHERE (${status}::text IS NULL OR status = ${status}) ORDER BY number DESC LIMIT ${opts.limit}`;
	const [count] = await sql<{ total: number }[]>`SELECT count(*)::int AS total FROM cases WHERE (${status}::text IS NULL OR status = ${status})`;
	const total = count!.total;
	return ok({ total, cases: rows.map(toRow) });
}

// Searches titles. % and _ in the query are taken literally.
export async function searchCases(sql: TenantSql, query: string, limit: number) {
	const pattern = `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
	const rows = await sql<{ number: number; title: string; severity: string; status: string; opened_at: Date }[]>`
		SELECT number, title, severity, status, opened_at FROM cases WHERE title ILIKE ${pattern} ORDER BY number DESC LIMIT ${limit}`;
	return ok({ cases: rows.map(toRow) });
}

async function caseId(sql: TenantSql, n: number): Promise<{ id: string; status: string } | undefined> {
	const [row] = await sql<{ id: string; status: string }[]>`SELECT id, status FROM cases WHERE number = ${n}`;
	return row;
}

export async function getCase(sql: TenantSql, n: number) {
	const [c] = await sql<{ id: string; number: number; title: string; severity: string; status: string; alert_id: string | null; opened_by: string; opened_at: Date; closed_by: string | null; closed_at: Date | null; pattern: string | null; summary: string | null; summary_severity: string | null; grouped_number: number | null }[]>`
		SELECT c.id, c.number, c.title, c.severity, c.status, c.alert_id, c.opened_by, c.opened_at, c.closed_by, c.closed_at,
			c.pattern, c.summary, c.summary_severity, g.number AS grouped_number
		FROM cases c LEFT JOIN cases g ON g.id = c.grouped_into WHERE c.number = ${n}`;
	if (!c) return notFound(`case ${caseNo(n)}`);
	const evidence = await sql<{ kind: string; summary: string; added_at: Date }[]>`
		SELECT kind, summary, added_at FROM evidence WHERE case_id = ${c.id} ORDER BY added_at`;
	const comments = await sql<{ author: string; body: string; created_at: Date }[]>`
		SELECT author, body, created_at FROM case_comments WHERE case_id = ${c.id} ORDER BY created_at`;
	const proposals = await sql<{ number: number; action: string; target: string; proposed_by: string; status: string; approved_by: string | null }[]>`
		SELECT number, action, target, proposed_by, status, approved_by FROM proposals WHERE case_id = ${c.id} ORDER BY number`;
	return ok({
		...toRow(c),
		alertId: c.alert_id,
		openedBy: c.opened_by,
		closedBy: c.closed_by,
		closedAt: iso(c.closed_at),
		groupedInto: c.grouped_number ? caseNo(c.grouped_number) : null,
		pattern: c.pattern,
		summary: c.summary,
		summarySeverity: c.summary_severity,
		evidence: evidence.map((e) => ({ kind: e.kind, summary: e.summary, addedAt: iso(e.added_at)! })),
		comments: comments.map((x) => ({ author: x.author, body: x.body, at: iso(x.created_at)! })),
		proposals: proposals.map((p) => ({ number: proposalNo(p.number), action: p.action, target: p.target, proposedBy: p.proposed_by, status: p.status, approvedBy: p.approved_by })),
	});
}

// One lock per company for picking case numbers; the queue consumer and the sweep take the same one.
export async function lockCaseNumbers(sql: TenantSql, orgId: string) {
	await sql`SELECT pg_advisory_xact_lock(hashtext(${"sentinel:case-numbers:" + orgId}))`;
}

export async function fileCase(
	sql: TenantSql,
	caller: Caller,
	c: { title: string; severity: (typeof SEVERITIES)[number]; alertId?: string; evidence?: string },
) {
	// Numbers count per company. Filing waits for any other filing in the same company (a lock that ends with the
	// transaction), so two filings at the same instant never pick the same number.
	await lockCaseNumbers(sql, caller.orgId);
	const [{ next }] = (await sql<{ next: number }[]>`SELECT coalesce(max(number), 0) + 1 AS next FROM cases`) as unknown as [{ next: number }];
	const [row] = await sql<{ id: string }[]>`
		INSERT INTO cases (org_id, number, title, severity, alert_id, opened_by)
		VALUES (${caller.orgId}, ${next}, ${c.title}, ${c.severity}, ${c.alertId ?? null}, ${caller.userId}) RETURNING id`;
	if (c.evidence) {
		await sql`INSERT INTO evidence (org_id, case_id, kind, summary, added_by) VALUES (${caller.orgId}, ${row!.id}, ${c.alertId ? "alert" : "note"}, ${c.evidence}, ${caller.userId})`;
	}
	return ok({ number: caseNo(next) });
}

export async function comment(sql: TenantSql, caller: Caller, n: number, body: string) {
	const c = await caseId(sql, n);
	if (!c) return notFound(`case ${caseNo(n)}`);
	await sql`INSERT INTO case_comments (org_id, case_id, author, body) VALUES (${caller.orgId}, ${c.id}, ${caller.userId}, ${body})`;
	return ok({ number: caseNo(n) });
}

export async function propose(sql: TenantSql, caller: Caller, n: number, action: (typeof ACTIONS)[number], target: string) {
	const c = await caseId(sql, n);
	if (!c) return notFound(`case ${caseNo(n)}`);
	if (c.status === "closed") return refused(`Case ${caseNo(n)} is closed.`);
	const [{ next }] = (await sql<{ next: number }[]>`SELECT coalesce(max(number), 0) + 1 AS next FROM proposals`) as unknown as [{ next: number }];
	await sql`INSERT INTO proposals (org_id, number, case_id, action, target, proposed_by) VALUES (${caller.orgId}, ${next}, ${c.id}, ${action}, ${target}, ${caller.userId})`;
	return ok({ proposal: proposalNo(next), case: caseNo(n), status: "proposed" });
}

// The two-person rule: nobody approves a proposal they made, whatever their role (step 11 design call).
export async function approve(sql: TenantSql, caller: Caller, p: number) {
	const [row] = await sql<{ id: string; proposed_by: string; status: string }[]>`SELECT id, proposed_by, status FROM proposals WHERE number = ${p} FOR UPDATE`;
	if (!row) return notFound(`proposal ${proposalNo(p)}`);
	if (row.proposed_by === caller.userId) return refused("You proposed this action. A second person must approve it.");
	if (row.status === "approved") return refused(`Proposal ${proposalNo(p)} is already approved.`);
	await sql`UPDATE proposals SET status = 'approved', approved_by = ${caller.userId}, approved_at = now() WHERE id = ${row.id}`;
	return ok({ proposal: proposalNo(p), status: "approved" });
}

export async function closeCase(sql: TenantSql, caller: Caller, n: number) {
	const c = await caseId(sql, n);
	if (!c) return notFound(`case ${caseNo(n)}`);
	if (c.status === "closed") return refused(`Case ${caseNo(n)} is already closed.`);
	await sql`UPDATE cases SET status = 'closed', closed_by = ${caller.userId}, closed_at = now() WHERE id = ${c.id}`;
	return ok({ number: caseNo(n), status: "closed" });
}

export async function setPolicy(sql: TenantSql, caller: Caller, key: (typeof POLICY_KEYS)[number], value: string) {
	await sql`
		INSERT INTO policies (org_id, key, value, changed_by) VALUES (${caller.orgId}, ${key}, ${value}, ${caller.userId})
		ON CONFLICT (org_id, key) DO UPDATE SET value = EXCLUDED.value, changed_by = EXCLUDED.changed_by, changed_at = now()`;
	return ok({ key, value });
}

export type AuditEntry = { tool: string; target?: string | null; result: "ok" | "refused" | "not_found" | "invalid" | "error"; reason?: string | null };

// One row per tool call, allowed or refused. Who, which company, role, what, when (the database clock) and the result.
export async function audit(sql: TenantSql, caller: Caller, e: AuditEntry) {
	await sql`
		INSERT INTO audit_log (org_id, actor, role, tool, target, result, reason)
		VALUES (${caller.orgId}, ${caller.userId}, ${caller.role}, ${e.tool}, ${e.target ?? null}, ${e.result}, ${e.reason ?? null})`;
}
