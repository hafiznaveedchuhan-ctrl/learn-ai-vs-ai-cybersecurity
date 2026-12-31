import { z } from "zod";
import { LIMITS, safeText } from "./common.ts";

// What a sender posts to /ingest: which tool wrote the alert, and the alert as that tool wrote it.
// "synthetic" must be true: this bootcamp never takes real data.
export const Envelope = z.object({
	seq: z.int().min(0).optional(),
	org: z.string().regex(/^[a-z0-9-]{1,40}$/, { error: "org must be a short lower-case name" }),
	synthetic: z.literal(true, { error: "only synthetic data is accepted" }),
	source: z.enum(["suricata", "syslog", "wazuh"], { error: "unknown source" }),
	event: z.record(z.string(), z.unknown(), { error: "event must be an object" }),
	note: safeText(LIMITS.short).optional(),
});
export type Envelope = z.infer<typeof Envelope>;
