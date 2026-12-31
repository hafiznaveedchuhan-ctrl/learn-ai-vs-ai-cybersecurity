// Alerts from the queue become cases, once each; the 15-minute sweep groups related ones into one case; the
// investigation writes its summary. Like cases.ts, every function receives a TenantSql already scoped to one
// company by src/tenant.ts and takes no company id of its own.
import type { Caller, TenantSql } from "../tenant.ts";
import { type AlertMessage, assetOf, sourceAddress } from "../queue/message.ts";
import { redact } from "../mcp/alerts.ts";
import { lockCaseNumbers, SEVERITIES } from "./cases.ts";

export type Filed = { number: string; title: string; severity: (typeof SEVERITIES)[number] };
export type FileResult = { filed: Filed[]; duplicates: number };

const sev = (n: number) => SEVERITIES[Math.min(4, Math.max(1, n)) - 1]!;
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);

// Files a batch of one company's alerts. An alert whose key is already stored changes nothing (a duplicate);
// every other alert gets its own case, its alert row and one line of evidence, in this one transaction.
export async function fileAlerts(sql: TenantSql, caller: Caller, messages: AlertMessage[]): Promise<FileResult> {
	await lockCaseNumbers(sql, caller.orgId);
	const keys = [...new Set(messages.map((m) => m.alertKey))];
	const known = new Set(
		(await sql<{ alert_key: string }[]>`SELECT alert_key FROM alerts WHERE alert_key = ANY(${keys})`).map((r) => r.alert_key),
	);
	const [{ next }] = (await sql<{ next: number }[]>`SELECT coalesce(max(number), 0) + 1 AS next FROM cases`) as unknown as [{ next: number }];
	let number = next;
	const filed: Filed[] = [];
	let duplicates = 0;
	for (const m of messages) {
		if (known.has(m.alertKey)) {
			duplicates++;
			continue;
		}
		known.add(m.alertKey);
		const a = m.alert;
		const title = clip(redact(a.title) || `${a.source} alert`, 200);
		const severity = sev(a.severity);
		const alertId = a.seq !== undefined ? `A-${a.seq}` : null;
		const [row] = await sql<{ id: string }[]>`
			INSERT INTO cases (org_id, number, title, severity, alert_id, opened_by)
			VALUES (${caller.orgId}, ${number}, ${title}, ${severity}, ${alertId}, ${caller.userId}) RETURNING id`;
		const seen = Number.isNaN(Date.parse(a.time)) ? m.receivedAt : a.time;
		await sql`
			INSERT INTO alerts (org_id, alert_key, request_id, seq, source, asset, src_addr, title, severity, seen_at, received_at, case_id)
			VALUES (${caller.orgId}, ${m.alertKey}, ${m.requestId}, ${a.seq ?? null}, ${a.source}, ${assetOf(a)}, ${sourceAddress(a)},
				${clip(redact(a.title) || a.source, 300)}, ${a.severity}, ${seen}, ${m.receivedAt}, ${row!.id})`;
		await sql`
			INSERT INTO evidence (org_id, case_id, kind, summary, added_by)
			VALUES (${caller.orgId}, ${row!.id}, 'alert', ${clip(`${a.source} on ${assetOf(a)} at ${a.time}: ${title}`, 1000)}, ${caller.userId})`;
		filed.push({ number: `C-${number}`, title, severity });
		number++;
	}
	return { filed, duplicates };
}

// The investigation's result: a plain-words summary and a severity, on an open case of this company.
export async function writeSummary(sql: TenantSql, caller: Caller, n: number, summary: string, severity: (typeof SEVERITIES)[number]) {
	const rows = await sql<{ number: number }[]>`
		UPDATE cases SET summary = ${clip(summary, 2000)}, summary_severity = ${severity}, summary_by = ${caller.userId}, summary_at = now()
		WHERE number = ${n} AND status = 'open' RETURNING number`;
	return rows.length === 1;
}

export type Pattern = { number: string; key: string; alerts: number; grouped: string[]; note: string; isNew: boolean };

// The sweep, for one company. It looks at alerts received in the window (the last hour plus one sweep interval,
// so an alert that arrives just after one sweep is still in the next) on open cases that are not patterns
// themselves. Alerts from the same address, and then alerts against the same asset, that were seen in the same
// hour are grouped (an hour by the time seen, so a day replayed at once still groups by when things happened):
// - if an open pattern case for that address or asset and hour already exists, their cases join it;
// - otherwise, when there are at least `min` alerts on at least two cases, a new pattern case is filed.
// The joined cases are marked grouped (pointing at the pattern case), their alerts move to it, and the pattern
// is noted in plain words. Grouped cases are no longer open, so a second sweep never groups them twice.
export async function sweep(sql: TenantSql, caller: Caller, opts: { windowMinutes: number; min: number }): Promise<Pattern[]> {
	await lockCaseNumbers(sql, caller.orgId);
	const since = sql`now() - make_interval(mins => ${opts.windowMinutes})`;
	const HOUR = sql`date_bin('60 minutes', a.seen_at, TIMESTAMPTZ '2000-01-01 00:00:00+00')`;
	const found: Pattern[] = [];
	for (const by of ["src_addr", "asset"] as const) {
		const groups = await sql<{ key: string; bin: Date; alerts: number; cases: number; max_sev: number }[]>`
			SELECT a.${sql(by)} AS key, ${HOUR} AS bin, count(*)::int AS alerts, count(DISTINCT a.case_id)::int AS cases,
				max(a.severity)::int AS max_sev
			FROM alerts a JOIN cases c ON c.id = a.case_id
			WHERE a.received_at >= ${since} AND c.status = 'open' AND c.pattern_key IS NULL AND a.${sql(by)} IS NOT NULL
			GROUP BY 1, 2
			ORDER BY count(*) DESC, 1, 2`;
		for (const g of groups) {
			const hour = new Date(g.bin).toISOString().slice(0, 13);
			const patternKey = `${by}:${g.key}@${hour}`;
			const what = by === "src_addr" ? `from ${g.key}` : `against ${g.key}`;
			const [existing] = await sql<{ id: string; number: number }[]>`
				SELECT id, number FROM cases WHERE pattern_key = ${patternKey} AND status = 'open' ORDER BY number DESC LIMIT 1`;
			if (!existing && (g.alerts < opts.min || g.cases < 2)) continue;
			let target = existing;
			if (!target) {
				const [{ next }] = (await sql<{ next: number }[]>`SELECT coalesce(max(number), 0) + 1 AS next FROM cases`) as unknown as [{ next: number }];
				const [row] = await sql<{ id: string }[]>`
					INSERT INTO cases (org_id, number, title, severity, opened_by, pattern_key, pattern)
					VALUES (${caller.orgId}, ${next}, ${clip(`Pattern: alerts ${what}`, 200)}, ${sev(g.max_sev)}, ${caller.userId}, ${patternKey}, 'pending')
					RETURNING id`;
				target = { id: row!.id, number: next };
			}
			const members = await sql<{ id: string; number: number }[]>`
				SELECT DISTINCT c.id, c.number FROM alerts a JOIN cases c ON c.id = a.case_id
				WHERE a.received_at >= ${since} AND c.status = 'open' AND c.pattern_key IS NULL AND a.${sql(by)} = ${g.key}
					AND ${HOUR} = ${g.bin}`;
			const ids = members.map((m) => m.id);
			await sql`UPDATE cases SET status = 'grouped', grouped_into = ${target.id} WHERE id = ANY(${ids})`;
			await sql`UPDATE alerts SET case_id = ${target.id} WHERE case_id = ANY(${ids})`;
			// The note describes everything on the pattern case now, earlier sweeps' alerts included.
			const [t] = await sql<{ alerts: number; first: Date; last: Date; top: string; max_sev: number }[]>`
				SELECT count(*)::int AS alerts, min(seen_at) AS first, max(seen_at) AS last,
					mode() WITHIN GROUP (ORDER BY title) AS top, max(severity)::int AS max_sev
				FROM alerts WHERE case_id = ${target.id}`;
			const minutes = Math.max(1, Math.round((new Date(t!.last).getTime() - new Date(t!.first).getTime()) / 60000));
			const note = clip(`${t!.alerts} alerts ${what} over ${minutes} minutes. Most common: ${t!.top}`, 500);
			await sql`
				UPDATE cases SET pattern = ${note}, title = ${clip(`Pattern: ${t!.alerts} alerts ${what}`, 200)}, severity = ${sev(t!.max_sev)}
				WHERE id = ${target.id}`;
			await sql`
				INSERT INTO evidence (org_id, case_id, kind, summary, added_by)
				VALUES (${caller.orgId}, ${target.id}, 'note', ${clip(`Sweep grouped ${members.length} cases: ${note}`, 1000)}, ${caller.userId})`;
			found.push({ number: `C-${target.number}`, key: patternKey, alerts: t!.alerts, grouped: members.map((m) => `C-${m.number}`), note, isNew: !existing });
		}
	}
	return found;
}

// Counts for a replay report: alerts stored, cases open, grouped and closed.
export async function counts(sql: TenantSql) {
	const [a] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM alerts`;
	const byStatus = await sql<{ status: string; n: number }[]>`SELECT status, count(*)::int AS n FROM cases GROUP BY status`;
	const s = Object.fromEntries(byStatus.map((r) => [r.status, r.n]));
	return { alerts: a!.n, open: s["open"] ?? 0, grouped: s["grouped"] ?? 0, closed: s["closed"] ?? 0 };
}
