// The 15-minute sweep (cron "*/15 * * * *"). For each company, under Sentinel's worker identity, it groups alerts
// from the same address or against the same asset into one case and notes the pattern. One company's failure is
// logged and does not stop the others.
import { allCompanies } from "./ingest/keys.ts";
import { withTenant } from "./tenant.ts";
import { workerCaller } from "./watch/tools.ts";
import * as alerts from "./cases/alerts.ts";
import * as cases from "./cases/cases.ts";
import type { Company, FiledCase } from "./watch/desk.ts";

export type SweepEnv = { AUTH_DB: D1Database; NEON: Hyperdrive };
export type SweepDesk = {
	casesFiled(company: Company, filed: FiledCase[]): Promise<void>;
	casesGrouped(company: Company, grouped: string[]): Promise<void>;
};

// The last hour, plus one interval: an alert that lands just after one sweep is still inside the next one.
// A pattern needs at least five alerts in one hour: fewer is ordinary noise (a few mistyped passwords, updates).
export const SWEEP = { windowMinutes: 60 + 15, min: 5 } as const;

export async function sweepAll(env: SweepEnv, deskFor: (orgId: string) => SweepDesk) {
	const out: { company: string; patterns: alerts.Pattern[]; error?: string }[] = [];
	for (const company of await allCompanies(env.AUTH_DB)) {
		const caller = workerCaller(company.orgId, company.orgSlug);
		try {
			const patterns = await withTenant(env.NEON, caller, async (sql) => {
				const p = await alerts.sweep(sql, caller, SWEEP);
				if (p.length) await cases.audit(sql, caller, { tool: "sweep", target: `${p.length} patterns`, result: "ok" });
				return p;
			});
			const desk = deskFor(company.orgId);
			const grouped = patterns.flatMap((p) => p.grouped);
			if (grouped.length) await desk.casesGrouped(company, grouped);
			const fresh: FiledCase[] = patterns.filter((p) => p.isNew).map((p) => ({ number: p.number, title: `Pattern ${p.key}`, severity: "high" }));
			if (fresh.length) await desk.casesFiled(company, fresh);
			out.push({ company: company.orgSlug, patterns });
		} catch (err) {
			console.log(JSON.stringify({ sweep: company.orgSlug, error: String(err).slice(0, 200) }));
			out.push({ company: company.orgSlug, patterns: [], error: "failed" });
		}
	}
	return out;
}
