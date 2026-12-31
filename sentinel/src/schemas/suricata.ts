import { z } from "zod";
import { ip, LIMITS, port, safeText, timestamp } from "./common.ts";

// Suricata EVE JSON, event_type "alert" (https://docs.suricata.io/en/latest/output/eve/eve-json-format.html).
// Unknown fields are dropped, not refused: a new Suricata version adds fields, and that is no reason to lose
// its alarms. Every field Sentinel uses is checked.
export const SuricataAlert = z.object({
	timestamp,
	event_type: z.literal("alert", { error: "event_type must be alert" }),
	src_ip: ip,
	src_port: port.optional(),
	dest_ip: ip,
	dest_port: port.optional(),
	proto: z.enum(["TCP", "UDP", "ICMP", "IPv6-ICMP", "SCTP"], { error: "unknown protocol" }),
	host: safeText(LIMITS.name).optional(),
	alert: z.object({
		signature_id: z.int().min(1).max(4_294_967_295),
		signature: safeText(),
		category: safeText(LIMITS.short),
		severity: z.int().min(1, { error: "severity must be 1 to 4" }).max(4, { error: "severity must be 1 to 4" }),
	}),
});
export type SuricataAlert = z.infer<typeof SuricataAlert>;
