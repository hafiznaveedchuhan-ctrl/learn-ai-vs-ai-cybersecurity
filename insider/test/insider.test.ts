import { test } from "node:test";
import assert from "node:assert/strict";
import { AuditLog } from "../src/audit.ts";
import { MakerChecker } from "../src/maker-checker.ts";
import { BreakGlass } from "../src/breakglass.ts";
import { toCases } from "../src/admin-alerts.ts";
import { runInsideJob } from "./lab/inside-job.ts";
import type { Staff } from "../src/roles.ts";

const T0 = "2027-03-20T08:00:00Z";

// --- maker-checker ---
test("the same person cannot prepare and approve, even a CISO", () => {
  const mc = new MakerChecker(new AuditLog());
  const ciso: Staff = { id: "ciso", roles: ["ciso"] };
  mc.prepare({ id: "c", kind: "limit_change", target: "x", detail: "raise" }, ciso, T0);
  const r = mc.approve("c", ciso, T0);
  assert.equal(r.ok, false);
  assert.match(r.reason!, /maker cannot be checker/);
});
test("a different, authorised person can approve", () => {
  const mc = new MakerChecker(new AuditLog());
  mc.prepare({ id: "c", kind: "limit_change", target: "x", detail: "raise" }, { id: "maker", roles: ["maker"] }, T0);
  assert.equal(mc.approve("c", { id: "checker", roles: ["checker"] }, T0).ok, true);
});
test("someone without approve rights cannot approve", () => {
  const mc = new MakerChecker(new AuditLog());
  mc.prepare({ id: "c", kind: "large_payment", target: "x", detail: "pay" }, { id: "maker", roles: ["maker"] }, T0);
  assert.equal(mc.approve("c", { id: "analyst", roles: ["analyst"] }, T0).ok, false);
});
test("a change can't be approved twice", () => {
  const mc = new MakerChecker(new AuditLog());
  mc.prepare({ id: "c", kind: "limit_change", target: "x", detail: "raise" }, { id: "m", roles: ["maker"] }, T0);
  assert.equal(mc.approve("c", { id: "c1", roles: ["checker"] }, T0).ok, true);
  assert.equal(mc.approve("c", { id: "c2", roles: ["checker"] }, T0).ok, false);
});

// --- break-glass ---
test("break-glass needs a senior role and a written reason", () => {
  const bg = new BreakGlass(new AuditLog());
  const now = Date.parse(T0);
  const dep: Staff = { id: "dep", roles: ["deputy"] };
  assert.equal(bg.open("b", { id: "maker", roles: ["maker"] }, "reason here", now, [dep]).ok, false); // wrong role
  assert.equal(bg.open("b", { id: "ops", roles: ["ops_lead"] }, "", now, [dep]).ok, false); // no reason
  assert.equal(bg.open("b", { id: "ops", roles: ["ops_lead"] }, "payments frozen", now, [dep]).ok, true);
});
test("break-glass expires after 30 minutes", () => {
  const bg = new BreakGlass(new AuditLog());
  const now = Date.parse(T0);
  bg.open("b", { id: "ops", roles: ["ops_lead"] }, "emergency", now, [{ id: "dep", roles: ["deputy"] }]);
  assert.equal(bg.active("b", now + 29 * 60000), true);
  assert.equal(bg.active("b", now + 31 * 60000), false);
});
test("the user cannot review their own break-glass; an independent reviewer can", () => {
  const bg = new BreakGlass(new AuditLog());
  const now = Date.parse(T0);
  const ops: Staff = { id: "ops", roles: ["ops_lead"] };
  const dep: Staff = { id: "dep", roles: ["deputy"] };
  bg.open("b", ops, "emergency", now, [dep]);
  assert.equal(bg.review("b", ops, now + 1000).ok, false); // self-review refused
  assert.equal(bg.review("b", dep, now + 2000).ok, true);
});
test("if no independent reviewer is free, the review is queued, never self-assigned", () => {
  const bg = new BreakGlass(new AuditLog());
  const now = Date.parse(T0);
  const ops: Staff = { id: "ops", roles: ["ops_lead"] };
  const r = bg.open("b", ops, "emergency", now, []); // only the user is around
  assert.equal(r.session!.reviewer, null);
  assert.equal(r.session!.reviewState, "queued");
  assert.ok(bg.pendingReviews().some(t => t.sessionId === "b" && t.assignedTo !== ops.id));
});

// --- admin alerts ---
test("risky admin actions raise cases; routine ones are grouped", () => {
  const audit = new AuditLog();
  audit.add({ ts: T0, action: "prepare:limit_change", actor: "a", outcome: "done" });
  audit.add({ ts: T0, action: "prepare:limit_change", actor: "b", outcome: "done" });
  audit.add({ ts: T0, action: "role_change", actor: "admin", target: "u", outcome: "done" });
  audit.add({ ts: T0, action: "approve:limit_change", actor: "a", outcome: "refused", reason: "maker cannot be checker" });
  const { raised, digest } = toCases(audit.all());
  assert.equal(raised.length, 2); // role_change + the refused approve
  assert.ok(digest.some(d => d.action === "prepare:limit_change" && d.count === 2));
});

// --- inside job end to end ---
test("the inside job is stopped on every attempt and raises cases", () => {
  const r = runInsideJob();
  assert.equal(r.selfApprove.ok, false);
  assert.equal(r.noReason.ok, false);
  assert.equal(r.goodApprove.ok, true);         // the legitimate two-person change still works
  assert.ok(r.cases.raised.length >= 3);         // self-approve refusal, break-glass attempt, disable-control attempt
  assert.ok(r.cases.raised.every(c => c.actor === "staff-mallory") === false || r.cases.raised.length >= 3);
});
