// What /ingest puts on the alert queue, and how an alert's idempotency key is made.
import { z } from "zod";
import type { Alert } from "../normalise.ts";

// The tenant envelope. orgId comes from the sender's ingest key (src/ingest/keys.ts), never from the alert's
// own "org" field; requestId names this one delivery attempt for the logs. The consumer checks every field again.
export const AlertMessage = z.object({
	v: z.literal(1),
	orgId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
	requestId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
	alertKey: z.string().regex(/^[0-9a-f]{64}$/),
	receivedAt: z.iso.datetime(),
	alert: z.object({
		source: z.enum(["suricata", "syslog", "wazuh"]),
		org: z.string().max(40),
		seq: z.number().int().min(0).optional(),
		time: z.string().max(40),
		host: z.string().min(1).max(200),
		severity: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
		title: z.string().min(1).max(4000),
	}).passthrough(),
});
export type AlertMessage = z.infer<typeof AlertMessage>;

// Keys in a fixed order, so the same alert always gives the same text, and so the same hash.
function canonical(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
	if (value && typeof value === "object") {
		const entries = Object.entries(value as Record<string, unknown>)
			.filter(([, v]) => v !== undefined)
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
		return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
	}
	return JSON.stringify(value);
}

// The idempotency key: the company plus the alert exactly as the box wrote it, time seen included, but without
// the sender's line number. A sender that sends the same alert again under a new number gets the same key;
// two different alerts differ in time, content or both.
export async function alertKey(orgId: string, alert: Alert): Promise<string> {
	const { seq: _seq, org: _org, ...rest } = alert;
	const text = `${orgId}\n${canonical(rest)}`;
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The address an alert came from, when the alert says so: Suricata's source, or "from <address>" (sshd) or
// "rip=<address>" (dovecot) and the like in a log line.
export function sourceAddress(alert: AlertMessage["alert"]): string | null {
	const a = alert as Record<string, unknown>;
	if (alert.source === "suricata" && typeof a["srcIp"] === "string") return a["srcIp"];
	const text = String(a["message"] ?? alert.title);
	const m = /\b(?:from|rip=|src=|srcip=|client=)\s*(\d{1,3}(?:\.\d{1,3}){3})\b/.exec(text);
	return m ? m[1]! : null;
}

// The device the alert is about, as a short name ("mail.valmora.lab" -> "mail").
export const assetOf = (alert: AlertMessage["alert"]) => alert.host.toLowerCase().split(".")[0]!.slice(0, 200) || "unknown";
