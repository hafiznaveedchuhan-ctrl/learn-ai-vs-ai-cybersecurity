// Turn the audit log's admin actions into Sentinel cases. Risky actions (a refused maker-checker, a break-glass
// open, disabling a control, a role change) each raise a case; routine, allowed actions are grouped into a daily
// digest so the team isn't flooded. This is how an inside job is seen fast without drowning in noise.
import type { AuditRow } from "./audit.ts";

export interface Case { level: "raise" | "digest"; action: string; actor: string; target?: string; why: string; ts: string }

const RISKY_ACTIONS = ["disable_control", "role_change"];
const RISKY_PREFIX = ["break_glass:open"];

export function toCases(rows: AuditRow[]): { raised: Case[]; digest: { action: string; count: number }[] } {
  const raised: Case[] = [];
  const digestMap = new Map<string, number>();
  for (const r of rows) {
    const risky =
      r.outcome === "refused" ||                               // any refused powerful action is worth a look
      RISKY_ACTIONS.includes(r.action) ||
      RISKY_PREFIX.some(p => r.action.startsWith(p));
    if (risky) {
      raised.push({
        level: "raise", action: r.action, actor: r.actor, target: r.target, ts: r.ts,
        why: r.outcome === "refused" ? `refused: ${r.reason ?? "control stopped it"}` : `sensitive admin action`,
      });
    } else {
      digestMap.set(r.action, (digestMap.get(r.action) ?? 0) + 1);
    }
  }
  const digest = [...digestMap].map(([action, count]) => ({ action, count })).sort((a, b) => b.count - a.count);
  return { raised, digest };
}
