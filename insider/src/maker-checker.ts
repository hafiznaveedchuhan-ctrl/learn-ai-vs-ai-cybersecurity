// Maker-checker for changing transfer limits and approving large payments. One person prepares; a DIFFERENT
// person approves. The same person can never do both, whatever roles they hold — a CISO cannot approve their own
// change. This is the control the whole step defends, so it fails closed and writes every attempt to the audit log.
import { hasRole, CAN_PREPARE, CAN_APPROVE } from "./roles.ts";
import type { Staff } from "./roles.ts";
import type { AuditLog } from "./audit.ts";

export interface Change {
  id: string; kind: "limit_change" | "large_payment"; target: string; detail: string;
  preparedBy: string; preparedAt: string; state: "prepared" | "approved" | "rejected";
  approvedBy?: string; approvedAt?: string;
}

export class MakerChecker {
  private changes = new Map<string, Change>();
  private audit: AuditLog;
  constructor(audit: AuditLog) { this.audit = audit; }

  prepare(c: { id: string; kind: Change["kind"]; target: string; detail: string }, by: Staff, now: string):
    { ok: boolean; reason?: string } {
    if (!hasRole(by, CAN_PREPARE)) {
      this.audit.add({ ts: now, action: `prepare:${c.kind}`, actor: by.id, target: c.target, outcome: "refused", reason: "not allowed to prepare" });
      return { ok: false, reason: "not allowed to prepare" };
    }
    this.changes.set(c.id, { ...c, preparedBy: by.id, preparedAt: now, state: "prepared" });
    this.audit.add({ ts: now, action: `prepare:${c.kind}`, actor: by.id, target: c.target, detail: c.detail, outcome: "done" });
    return { ok: true };
  }

  approve(changeId: string, by: Staff, now: string): { ok: boolean; reason?: string } {
    const c = this.changes.get(changeId);
    if (!c) return { ok: false, reason: "no such change" };
    if (c.state !== "prepared") return { ok: false, reason: `change is ${c.state}` };
    // the heart of maker-checker: the approver must not be the preparer, whatever roles they hold
    if (by.id === c.preparedBy) {
      this.audit.add({ ts: now, action: `approve:${c.kind}`, actor: by.id, target: c.target, outcome: "refused", reason: "maker cannot be checker" });
      return { ok: false, reason: "maker cannot be checker" };
    }
    if (!hasRole(by, CAN_APPROVE)) {
      this.audit.add({ ts: now, action: `approve:${c.kind}`, actor: by.id, target: c.target, outcome: "refused", reason: "not allowed to approve" });
      return { ok: false, reason: "not allowed to approve" };
    }
    c.state = "approved"; c.approvedBy = by.id; c.approvedAt = now;
    this.audit.add({ ts: now, action: `approve:${c.kind}`, actor: by.id, target: c.target, detail: `prepared by ${c.preparedBy}`, outcome: "done" });
    return { ok: true };
  }

  get(id: string): Change | undefined { return this.changes.get(id); }
}
