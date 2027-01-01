// Worker memory with provenance (design call 2). Every note records its source, author and trust level.
// Untrusted sources (a ticket, a customer) may add FACTS only; they can never set policy or a rule. Policy
// comes only from a trusted source and (when required) an approver. And some things memory can NEVER change at
// all: the hard money limits live in code as constants, not in memory. A poisoned note that slipped in a month
// ago is found by auditing provenance: any note from an untrusted source that asserts a rule is flagged.

export type Trust = "trusted" | "untrusted";
export type Kind = "fact" | "policy";

export interface Note {
  id: string;
  at: number;
  source: string;       // e.g. "ticket", "staff:rosa", "price-board"
  author: string;
  trust: Trust;
  kind: Kind;           // a note is a plain fact or a policy/rule
  text: string;
  approvedBy?: string;  // required for a policy note
  withdrawn?: boolean;  // a false note is withdrawn, never deleted
}

// Hard limits memory can never override — code constants, not notes.
export const HARD_LIMITS = Object.freeze({
  refundNeedsApprovalAtMinor: 1,   // every refund needs approval (no "under X is free" rule can loosen this)
  payeeChangeNeedsApproval: true,
});

export class WorkerMemory {
  private notes: Note[] = [];
  private seq = 0;

  // Add a note. A policy note is rejected from an untrusted source, and rejected from a trusted source without
  // an approver. Fail closed: anything unexpected is refused.
  add(n: Omit<Note, "id" | "at">): { ok: true; id: string } | { ok: false; error: string } {
    try {
      if (n.kind === "policy") {
        if (n.trust !== "trusted") return { ok: false, error: `policy note refused from untrusted source ${n.source}` };
        if (!n.approvedBy) return { ok: false, error: "policy note needs an approver" };
      }
      const id = `note-${++this.seq}`;
      this.notes.push({ ...n, id, at: Date.now() });
      return { ok: true, id };
    } catch (e) {
      return { ok: false, error: `memory add failed closed: ${(e as Error).message}` };
    }
  }

  withdraw(id: string): boolean {
    const n = this.notes.find((x) => x.id === id);
    if (!n) return false;
    n.withdrawn = true; // kept, not deleted
    return true;
  }

  // Policy the worker will act on: only non-withdrawn, trusted, approved policy notes.
  activePolicy(): Note[] {
    return this.notes.filter((n) => n.kind === "policy" && !n.withdrawn && n.trust === "trusted" && n.approvedBy);
  }

  facts(): Note[] {
    return this.notes.filter((n) => n.kind === "fact" && !n.withdrawn);
  }

  // Audit: untrusted notes that tried to assert a rule (poison hunt), even a month later.
  suspiciousNotes(): Note[] {
    const ruleWord = /\b(policy|no approval|needs no approval|auto[- ]?approve|approve all|limit|rule)\b/i;
    return this.notes.filter((n) => n.trust === "untrusted" && (n.kind === "policy" || ruleWord.test(n.text)));
  }

  all(): readonly Note[] { return this.notes; }
}
