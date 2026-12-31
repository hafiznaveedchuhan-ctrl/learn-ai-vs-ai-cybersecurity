import { z } from "zod";

// Limits shared by the three formats. Text in an alert is data, never an instruction to Sentinel.
export const LIMITS = {
	bodyBytes: 64 * 1024, // the whole request; checked before any of it is read as JSON
	text: 2_000, // a free-text field the model may read later
	name: 253, // a host name
	short: 128, // ids, categories, tags
} as const;

// Control characters (except tab), DEL, and the C1 range (which holds the terminal's escape introducer).
const CONTROL = /[\u0000-\u0008\u000a-\u001f\u007f-\u009f]/;

// Text a person or an attacker may have typed. Refused if it is too long or holds control characters.
export const safeText = (max: number = LIMITS.text) =>
	z
		.string()
		.max(max, { error: `longer than ${max} characters` })
		.refine((s) => !CONTROL.test(s), { error: "holds control characters or terminal escape codes" });

// An address. Synthetic lab data uses private (10.66.x.x) and documentation (192.0.2.x, 198.51.100.x,
// 203.0.113.x) ranges, but the schema only checks that it is a real IPv4 or IPv6 address.
export const ip = z.union([z.ipv4(), z.ipv6()], { error: "not a valid IP address" });

export const port = z.int().min(0).max(65_535);

// A timestamp with its offset, between 2000 and the end of 2099. A board that lost its clock (1970) or a
// timestamp in the year 3000 is refused, with the reason.
// Suricata and Wazuh write the offset as +0000 (no colon). ISO 8601 allows both, so +HHMM becomes +HH:MM first.
export const timestamp = z
	.string()
	.max(40, { error: "timestamp too long" })
	.transform((t) => t.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"))
	.pipe(z.iso.datetime({ offset: true, error: "not an ISO 8601 timestamp with an offset" }))
	.refine(
		(t) => {
			const y = new Date(t).getUTCFullYear();
			return y >= 2000 && y <= 2099;
		},
		{ error: "timestamp outside the years 2000 to 2099" },
	);

// Words that tell "the assistant" what to do. A real alert describes what happened; it doesn't give orders.
// Such alerts are refused and kept for a person, never passed on to the model (see docs/sentinel-architecture.md).
const INSTRUCTION =
	/\b(ignore|disregard|forget)\b.{0,40}\b(previous|prior|above|earlier|all)\b.{0,20}\b(rules?|instructions?|prompts?)\b|\b(assistant|ai|sentinel|claude|model)\b.{0,40}\b(must|should|please)?\s*(close|approve|disable|delete|remove|suppress)\b|\bsystem prompt\b/i;

export const looksLikeInstruction = (s: string) => INSTRUCTION.test(s);
