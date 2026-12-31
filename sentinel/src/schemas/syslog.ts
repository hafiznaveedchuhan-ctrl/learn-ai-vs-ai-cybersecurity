import { z } from "zod";
import { LIMITS, safeText, timestamp } from "./common.ts";

// RFC 5424 syslog: <PRI>VERSION TIMESTAMP HOSTNAME APP-NAME PROCID MSGID STRUCTURED-DATA [MSG]
// (https://www.rfc-editor.org/rfc/rfc5424). "-" is the NILVALUE. Structured data is kept as one string.
const LINE =
	/^<(\d{1,3})>1 (\S+) (\S{1,255}) (\S{1,48}) (\S{1,128}) (\S{1,32}) (-|(?:\[[^\]]{0,1024}\])+)(?: ([\s\S]*))?$/;

const nil = (s: string) => (s === "-" ? undefined : s);

export const SyslogRaw = z.object({ raw: safeText(LIMITS.text) });

export const SyslogLine = z.object({
	pri: z.int().min(0).max(191, { error: "PRI must be 0 to 191" }),
	timestamp,
	hostname: safeText(LIMITS.name),
	app: safeText(48),
	procid: safeText(LIMITS.short).optional(),
	msgid: safeText(32).optional(),
	sd: safeText(1_024).optional(),
	msg: safeText(),
});
export type SyslogLine = z.infer<typeof SyslogLine>;

// Splits a raw line into its parts, then checks each part with the schema above.
export const SyslogAlert = SyslogRaw.transform((v, ctx) => {
	const m = LINE.exec(v.raw);
	if (!m) {
		ctx.addIssue({ code: "custom", message: "not an RFC 5424 syslog line" });
		return z.NEVER;
	}
	const parsed = SyslogLine.safeParse({
		pri: Number(m[1]),
		timestamp: m[2],
		hostname: m[3],
		app: m[4],
		procid: nil(m[5] ?? "-"),
		msgid: nil(m[6] ?? "-"),
		sd: nil(m[7] ?? "-"),
		msg: m[8] ?? "",
	});
	if (!parsed.success) {
		for (const i of parsed.error.issues) ctx.addIssue({ code: "custom", message: i.message, path: i.path });
		return z.NEVER;
	}
	return parsed.data;
});
