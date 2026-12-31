import { z } from "zod";
import { looksLikeInstruction } from "./schemas/common.ts";
import { Envelope } from "./schemas/envelope.ts";
import { SuricataAlert } from "./schemas/suricata.ts";
import { SyslogAlert } from "./schemas/syslog.ts";
import { WazuhAlert } from "./schemas/wazuh.ts";

// One alert type for every source: a discriminated union on "source". Severity is 1 (low) to 4 (critical).
type Base = {
	org: string;
	seq?: number | undefined;
	time: string;
	host: string;
	severity: 1 | 2 | 3 | 4;
	title: string;
};
export type Alert =
	| (Base & { source: "suricata"; signatureId: number; srcIp: string; dstIp: string; dstPort?: number | undefined; proto: string })
	| (Base & { source: "syslog"; app: string; message: string })
	| (Base & { source: "wazuh"; ruleId: string; level: number; agentIp?: string | undefined });

export type Result = { ok: true; alert: Alert } | { ok: false; reason: string; source?: string | undefined; org?: string | undefined };

const reasonOf = (e: z.ZodError) =>
	e.issues
		.slice(0, 3)
		.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message))
		.join("; ");

// Suricata: 1 is the most severe. Sentinel: 4 is the most severe.
const fromSuricata = (s: number) => (5 - s) as 1 | 2 | 3 | 4;
// Syslog: severity is PRI mod 8, 0 (emergency) to 7 (debug).
const fromSyslog = (pri: number): 1 | 2 | 3 | 4 => {
	const s = pri % 8;
	return s <= 2 ? 4 : s === 3 ? 3 : s === 4 ? 2 : 1;
};
// Wazuh: level 0 to 15.
const fromWazuh = (l: number): 1 | 2 | 3 | 4 => (l >= 12 ? 4 : l >= 8 ? 3 : l >= 4 ? 2 : 1);

// Parses an already-decoded JSON value. Nothing reaches the normalisers below unless its schema passed.
export function parseAlert(input: unknown): Result {
	const env = Envelope.safeParse(input);
	if (!env.success) return { ok: false, reason: reasonOf(env.error) };
	const { org, seq, source, event } = env.data;
	const refuse = (reason: string): Result => ({ ok: false, reason, source, org });

	switch (source) {
		case "suricata": {
			const r = SuricataAlert.safeParse(event);
			if (!r.success) return refuse(reasonOf(r.error));
			const e = r.data;
			if (looksLikeInstruction(e.alert.signature)) return refuse("alert.signature: looks like an instruction, not an alert");
			return {
				ok: true,
				alert: {
					source, org, seq, time: e.timestamp, host: e.host ?? e.dest_ip, severity: fromSuricata(e.alert.severity),
					title: e.alert.signature, signatureId: e.alert.signature_id, srcIp: e.src_ip, dstIp: e.dest_ip,
					dstPort: e.dest_port, proto: e.proto,
				},
			};
		}
		case "syslog": {
			const r = SyslogAlert.safeParse(event);
			if (!r.success) return refuse(reasonOf(r.error));
			const e = r.data;
			if (looksLikeInstruction(e.msg)) return refuse("msg: looks like an instruction, not an alert");
			return {
				ok: true,
				alert: { source, org, seq, time: e.timestamp, host: e.hostname, severity: fromSyslog(e.pri), title: `${e.app}: ${e.msg.slice(0, 120)}`, app: e.app, message: e.msg },
			};
		}
		case "wazuh": {
			const r = WazuhAlert.safeParse(event);
			if (!r.success) return refuse(reasonOf(r.error));
			const e = r.data;
			if (looksLikeInstruction(e.rule.description)) return refuse("rule.description: looks like an instruction, not an alert");
			return {
				ok: true,
				alert: { source, org, seq, time: e.timestamp, host: e.agent.name, severity: fromWazuh(e.rule.level), title: e.rule.description, ruleId: e.rule.id, level: e.rule.level, agentIp: e.agent.ip },
			};
		}
	}
}
