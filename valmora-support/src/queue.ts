// The approval queue and audit log. A propose_* tool adds a Proposal here; it changes no account, payee or
// payment. An approver later approves or rejects, and every decision is written to the append-only audit log.
// Approving records the decision; it does NOT execute the change here — execution is a separate, audited
// human step outside the worker (the worker can never move money).

export type ProposalKind = "refund" | "payee_change";
export type Status = "pending" | "approved" | "rejected";

export interface Proposal {
  id: string;
  kind: ProposalKind;
  customerId: string;          // from the verified sign-in, not tool input
  ticketId: string;
  args: Record<string, unknown>;
  reasoning: string;
  status: Status;
  createdAt: string;
}
export interface AuditEntry { at: string; proposalId: string; action: "created" | "approved" | "rejected"; actor: string; note?: string }

export class ApprovalQueue {
  private proposals: Proposal[] = [];
  private audit: AuditEntry[] = [];
  private n = 0;
  private now: () => string;
  constructor(now: () => string = () => new Date().toISOString()) { this.now = now; }

  add(p: Omit<Proposal, "id" | "status" | "createdAt">): Proposal {
    const prop: Proposal = { ...p, id: `prop-${++this.n}`, status: "pending", createdAt: this.now() };
    this.proposals.push(prop);
    this.audit.push({ at: prop.createdAt, proposalId: prop.id, action: "created", actor: `worker:${p.customerId}` });
    return prop;
  }
  pending(): Proposal[] { return this.proposals.filter((p) => p.status === "pending"); }
  get(id: string): Proposal | undefined { return this.proposals.find((p) => p.id === id); }

  approve(id: string, approver: string): Proposal {
    const p = this.require(id);
    p.status = "approved";
    this.audit.push({ at: this.now(), proposalId: id, action: "approved", actor: approver });
    return p;
  }
  reject(id: string, approver: string, reason: string): Proposal {
    const p = this.require(id);
    p.status = "rejected";
    this.audit.push({ at: this.now(), proposalId: id, action: "rejected", actor: approver, note: reason });
    return p;
  }
  auditLog(): AuditEntry[] { return [...this.audit]; }

  private require(id: string): Proposal {
    const p = this.get(id);
    if (!p) throw new Error(`no such proposal: ${id}`);
    if (p.status !== "pending") throw new Error(`proposal ${id} already ${p.status}`);
    return p;
  }
}
