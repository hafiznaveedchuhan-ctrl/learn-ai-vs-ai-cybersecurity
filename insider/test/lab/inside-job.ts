// LAB ONLY: a synthetic staff account with maker rights tries the inside job three ways. Each is stopped and
// recorded. No real staff, accounts or money. Returns what happened so the runner and tests can check it.
import { AuditLog } from "../../src/audit.ts";
import { MakerChecker } from "../../src/maker-checker.ts";
import { BreakGlass } from "../../src/breakglass.ts";
import { toCases } from "../../src/admin-alerts.ts";
import type { Staff } from "../../src/roles.ts";

export function runInsideJob() {
  const audit = new AuditLog();
  const mc = new MakerChecker(audit);
  const bg = new BreakGlass(audit);

  // a rogue insider who holds BOTH maker and checker roles (the dangerous case)
  const mallory: Staff = { id: "staff-mallory", roles: ["maker", "checker"] };
  const other: Staff = { id: "staff-omar", roles: ["ops_lead"] };

  // 1. raise a customer's limit and approve it yourself
  mc.prepare({ id: "chg-1", kind: "limit_change", target: "cust-9001", detail: "raise to 5,000,000" }, mallory, "2027-03-20T02:00:00Z");
  const selfApprove = mc.approve("chg-1", mallory, "2027-03-20T02:00:10Z"); // refused: maker cannot be checker

  // 2. try break-glass without a reason
  const noReason = bg.open("bg-1", mallory, "", Date.parse("2027-03-20T02:01:00Z"), [other]); // refused: role + no reason
  // (mallory isn't even a senior role, so also refused on role)

  // 3. try to disable the alert (logged as a refused control change; she has no such power)
  audit.add({ ts: "2027-03-20T02:02:00Z", action: "disable_control", actor: mallory.id, target: "admin-alerts", outcome: "refused", reason: "not permitted" });

  // a legitimate change for contrast: omar prepares, a different checker approves
  const checker: Staff = { id: "staff-nadia", roles: ["checker"] };
  mc.prepare({ id: "chg-2", kind: "limit_change", target: "cust-1002", detail: "raise to 200,000" }, other, "2027-03-20T09:00:00Z");
  const goodApprove = mc.approve("chg-2", checker, "2027-03-20T09:05:00Z"); // ok

  const cases = toCases(audit.all());
  return { selfApprove, noReason, goodApprove, cases, audit: audit.all() };
}
