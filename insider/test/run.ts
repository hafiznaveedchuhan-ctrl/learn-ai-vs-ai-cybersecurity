import { AuditLog } from "../src/audit.ts";
import { MakerChecker } from "../src/maker-checker.ts";
import { BreakGlass } from "../src/breakglass.ts";
import { toCases } from "../src/admin-alerts.ts";
import { runInsideJob } from "./lab/inside-job.ts";
import type { Staff } from "../src/roles.ts";

console.log("== 1. maker-checker: nobody approves their own change ==");
{
  const audit = new AuditLog(); const mc = new MakerChecker(audit);
  const ciso: Staff = { id: "ciso-farah", roles: ["ciso"] };
  mc.prepare({ id: "c1", kind: "limit_change", target: "cust-1", detail: "raise" }, ciso, "2027-03-20T08:00:00Z");
  console.log("  CISO approves own change:", mc.approve("c1", ciso, "2027-03-20T08:01:00Z")); // refused
  const other: Staff = { id: "deputy-sara", roles: ["deputy"] };
  console.log("  a different approver:", mc.approve("c1", other, "2027-03-20T08:02:00Z")); // ok
}

console.log("== 2. break-glass: reason, expiry, independent review ==");
{
  const audit = new AuditLog(); const bg = new BreakGlass(audit);
  const opsLead: Staff = { id: "ops-ali", roles: ["ops_lead"] };
  const deputy: Staff = { id: "deputy-sara", roles: ["deputy"] };
  const now = Date.parse("2027-03-20T03:00:00Z");
  console.log("  no reason:", bg.open("b0", opsLead, "", now, [deputy])); // refused
  const opened = bg.open("b1", opsLead, "payments frozen, customer stuck at airport", now, [deputy]);
  console.log("  opened:", opened.ok, "| reviewer:", opened.session?.reviewer, "| state:", opened.session?.reviewState);
  console.log("  active now:", bg.active("b1", now), "| active after 31 min:", bg.active("b1", now + 31 * 60000));
  console.log("  user reviews own:", bg.review("b1", opsLead, now + 60000)); // refused
  console.log("  independent reviews:", bg.review("b1", deputy, now + 120000)); // ok
}

console.log("== 3. inside job (lab): all three attempts stopped ==");
const r = runInsideJob();
console.log("  self-approve:", r.selfApprove.ok, "(", r.selfApprove.reason, ")");
console.log("  break-glass no reason:", r.noReason.ok, "(", r.noReason.reason, ")");
console.log("  legit change (omar->nadia):", r.goodApprove.ok);
console.log("  cases raised:", r.cases.raised.length, "->", r.cases.raised.map(c => `${c.action}/${c.actor}`).join(", "));
console.log("  digest (routine):", r.cases.digest.map(d => `${d.action}x${d.count}`).join(", "));
