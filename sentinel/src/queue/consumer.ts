// The alert queue's consumer. Cloudflare Queues delivers at least once, so the same message can arrive twice
// (and a sender can send the same alert twice): filing is idempotent on the alert's key, so a repeat changes nothing.
// A message that fails is retried; after three failures the queue moves it to the dead-letter queue (see
// cloudflare.config.ts), where it waits for a person instead of failing forever.
import { AlertMessage } from "./message.ts";
import { companyById } from "../ingest/keys.ts";
import { withTenant } from "../tenant.ts";
import { workerCaller } from "../watch/tools.ts";
import * as alerts from "../cases/alerts.ts";
import * as cases from "../cases/cases.ts";
import type { Company, FiledCase } from "../watch/desk.ts";

export type ConsumerEnv = { AUTH_DB: D1Database; NEON: Hyperdrive };
export type Desk = { casesFiled(company: Company, filed: FiledCase[]): Promise<void> };
export type ConsumeReport = { filed: number; duplicates: number; invalid: number; unknownCompany: number; retried: number };

export async function consume(batch: MessageBatch<unknown>, env: ConsumerEnv, deskFor: (orgId: string) => Desk): Promise<ConsumeReport> {
	const report: ConsumeReport = { filed: 0, duplicates: 0, invalid: 0, unknownCompany: 0, retried: 0 };
	const byOrg = new Map<string, { msg: Message<unknown>; body: AlertMessage }[]>();
	for (const msg of batch.messages) {
		const parsed = AlertMessage.safeParse(msg.body);
		if (!parsed.success) {
			// Never valid, never will be: retrying can't help. Logged, acknowledged, never filed.
			console.log(JSON.stringify({ queue: "alerts", dropped: "invalid message", id: msg.id }));
			report.invalid++;
			msg.ack();
			continue;
		}
		const list = byOrg.get(parsed.data.orgId) ?? [];
		list.push({ msg, body: parsed.data });
		byOrg.set(parsed.data.orgId, list);
	}

	for (const [orgId, items] of byOrg) {
		// The envelope named a company; check it again here, before touching any data: it must still exist.
		const company = await companyById(env.AUTH_DB, orgId);
		if (!company) {
			console.log(JSON.stringify({ queue: "alerts", dropped: "unknown company", count: items.length }));
			report.unknownCompany += items.length;
			for (const i of items) i.msg.ack();
			continue;
		}
		const caller = workerCaller(company.orgId, company.orgSlug);
		try {
			const result = await withTenant(env.NEON, caller, async (sql) => {
				const r = await alerts.fileAlerts(sql, caller, items.map((i) => i.body));
				await cases.audit(sql, caller, { tool: "queue:file_alerts", target: `${r.filed.length} filed, ${r.duplicates} duplicate`, result: "ok" });
				return r;
			});
			report.filed += result.filed.length;
			report.duplicates += result.duplicates;
			if (result.filed.length) await deskFor(company.orgId).casesFiled(company, result.filed);
			for (const i of items) i.msg.ack();
		} catch (err) {
			console.log(JSON.stringify({ queue: "alerts", retry: String(err).slice(0, 200), count: items.length }));
			report.retried += items.length;
			for (const i of items) i.msg.retry();
		}
	}
	return report;
}
