// explain_alert's answer: the design call in step-10-sentinels-mcp-server/NOTES.md, option 2.
// A short summary only. Never the raw log, a secret, another company's data, or a person's name or email.
import type { StoredAlert } from "./alerts.ts";
import { redact, shortHost } from "./alerts.ts";
import { findAsset } from "./assets.ts";

export const SEVERITY = { 1: "low", 2: "medium", 3: "high", 4: "critical" } as const;

type Kind = { test: RegExp; what: string; next: string; bump?: number };
const KINDS: Kind[] = [
	{ test: /failed password|authentication failure|invalid user/i, what: "A sign-in failed with a wrong password.", next: "Check whether the same address keeps failing; one miss is usually a typo." },
	{ test: /login session opened|session opened|accepted password/i, what: "Someone signed in successfully.", next: "Nothing to do unless the time or the source is unusual for this asset." },
	{ test: /brute|multiple.*fail|repeated/i, what: "Many failed sign-ins in a short time, which looks like password guessing.", next: "Look at the source address and consider blocking it after a person approves.", bump: 1 },
	{ test: /scan|nmap|probe|sweep/i, what: "Something is probing this host's ports.", next: "Find out whether the source is a known scanner; if not, look at what else it touched." },
	{ test: /sql|injection|xss|exploit|cve-|shellcode/i, what: "A request matched an attack pattern against a service.", next: "Check the service's logs for this request and whether it succeeded.", bump: 1 },
	{ test: /malware|trojan|c2|command and control|beacon/i, what: "Traffic matched known malicious software.", next: "Isolate the source machine for a look, after a person approves.", bump: 1 },
	{ test: /user-agent|policy/i, what: "Traffic broke a network policy rule, usually ordinary software updates.", next: "Usually nothing; confirm the source is a server that updates itself." },
	{ test: /dns/i, what: "An unusual name lookup was seen.", next: "Check which machine made it and whether the name is known." },
];

const kindOf = (title: string) => KINDS.find((k) => k.test.test(title));

export type Explanation = {
	alertId: string;
	time: string;
	source: "suricata" | "syslog" | "wazuh";
	severity: "low" | "medium" | "high" | "critical";
	name: string;
	asset: string;
	whatItIs: string;
	worry: "none" | "low" | "medium" | "high";
	nextStep: string;
};

export function explain(a: StoredAlert): Explanation {
	const k = kindOf(a.title);
	const asset = findAsset(a.org, a.host);
	let level: number = a.severity + (k?.bump ?? 0);
	if (asset && (asset.criticality === "critical" || asset.criticality === "high")) level += 0.5;
	const worry = level >= 4 ? "high" : level >= 3 ? "medium" : level >= 2 ? "low" : "none";
	return {
		alertId: a.id,
		time: a.time,
		source: a.source,
		severity: SEVERITY[a.severity],
		name: redact(a.title).slice(0, 120),
		asset: asset ? `${asset.hostname} (${asset.role})` : `${shortHost(a.host)} (not in the asset list)`,
		whatItIs: k?.what ?? `A ${a.source} alert of ${SEVERITY[a.severity]} severity.`,
		worry,
		nextStep: k?.next ?? "Look at the asset's recent alerts to see whether this one is part of a pattern.",
	};
}
