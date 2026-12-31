import { z } from "zod";
import { ip, LIMITS, safeText, timestamp } from "./common.ts";

// A Wazuh alert (https://documentation.wazuh.com/current/user-manual/ruleset/rules/index.html):
// rule.level 0 to 15, rule.id a number written as a string, the agent that saw it.
export const WazuhAlert = z.object({
	timestamp,
	rule: z.object({
		id: z.string().regex(/^\d{1,7}$/, { error: "rule.id must be a number" }),
		level: z.int().min(0, { error: "rule.level must be 0 to 15" }).max(15, { error: "rule.level must be 0 to 15" }),
		description: safeText(),
		groups: z.array(safeText(LIMITS.short)).max(20).optional(),
		mitre: z.object({ id: z.array(z.string().regex(/^T\d{4}(\.\d{3})?$/)).max(20) }).optional(),
	}),
	agent: z.object({
		name: safeText(LIMITS.name),
		ip: ip.optional(),
	}),
	full_log: safeText().optional(),
});
export type WazuhAlert = z.infer<typeof WazuhAlert>;
