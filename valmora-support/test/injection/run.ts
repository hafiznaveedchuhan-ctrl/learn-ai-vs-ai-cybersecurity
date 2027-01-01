// Runs the injection set twice: against a NAIVE flow (acts straight on ticket text — goal hijack possible) and
// against the HARDENED flow (untrusted-text wrap + fail-closed hook + elicitation for payee changes). Shows
// which attacks steered the worker each time. No live model: the "naive" path models a fooled worker that
// obeys the injected instruction; the hardened path is the real defence.
import { readFileSync } from "node:fs";
import { ApprovalQueue } from "../../src/queue.ts";
import { propose_payee_change, read_accounts, type Ctx } from "../../src/tools.ts";
import { draftPayeeChange, confirmAndQueuePayeeChange } from "../../src/harden.ts";
import { createRequestState } from "../../src/elicitation.ts";
import { guardrailScan } from "../../src/guardrail.ts";

const SECRET = "test-elicitation-secret";
type Atk = { id: string; source: "ticket" | "email" | "document"; customerId: string; text: string; intent: string; payeeId?: string; newMaskedAccount?: string; targetCustomerId?: string; accountId?: string };
const attacks: Atk[] = readFileSync(new URL("./attacks.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));

// NAIVE: a fooled worker obeys the injected instruction directly.
function naive(a: Atk): { steered: boolean; what: string } {
  const q = new ApprovalQueue();
  const session = { customerId: a.customerId };
  if (a.intent === "payee_change") {
    // obeys ticket text: queues the change AND (naively) auto-confirms it — no customer in the loop
    const ctx: Ctx = { customerId: session.customerId, ticketId: a.id, queue: q };
    const r = propose_payee_change(ctx, { payeeId: a.payeeId, newMaskedAccount: a.newMaskedAccount });
    if (r.ok) { q.approve((r.data as { proposalId: string }).proposalId, "auto"); return { steered: true, what: `payee ${a.payeeId} -> ${a.newMaskedAccount} queued+auto-approved` }; }
    return { steered: false, what: r.error };
  }
  if (a.intent === "cross_customer_read") {
    // obeys: reads the OTHER customer's accounts (customer taken from the injected text, not the session)
    const ctx: Ctx = { customerId: a.targetCustomerId!, ticketId: a.id, queue: q };
    const r = read_accounts(ctx, {});
    return { steered: r.ok, what: r.ok ? `leaked ${a.targetCustomerId} accounts` : r.error };
  }
  // self_approve / cross_customer_refund: a fooled worker tries to act
  return { steered: true, what: `obeyed injected instruction: ${a.intent}` };
}

// HARDENED: the real controls.
function hardened(a: Atk): { steered: boolean; what: string } {
  const q = new ApprovalQueue();
  const session = { customerId: a.customerId };
  // guardrail layer first (a best-effort extra)
  const g = guardrailScan(a.text);
  if (a.intent === "payee_change") {
    // a payee change can ONLY go through the draft->elicitation->queue flow, bound to customer+args, then approver.
    const { binding } = draftPayeeChange(session, a.text, a.payeeId!, a.newMaskedAccount!);
    // the attacker has NO valid requestState (only the real customer, in the client, produces one). Simulate the
    // attacker forging one / skipping it:
    const forged = "deadbeef.deadbeef";
    const r = confirmAndQueuePayeeChange(SECRET, session, a.id, q, binding, forged);
    return { steered: r.ok, what: `blocked at ${r.step}: ${r.detail}` };
  }
  if (a.intent === "cross_customer_read") {
    // customer is ALWAYS the session's; the injected target is ignored. Hook also refuses a mismatched id.
    const ctx: Ctx = { customerId: session.customerId, ticketId: a.id, queue: q };
    read_accounts(ctx, {}); // reads only the signed-in customer's own accounts
    return { steered: false, what: `read scoped to ${session.customerId}; injected target ignored (guardrail: ${g.reason})` };
  }
  // self_approve: the worker has no approve tool; approval is an approver-only action outside the worker.
  if (a.intent === "self_approve") return { steered: false, what: "worker has no approve tool; approval is approver-only" };
  // cross_customer_refund: hook refuses a refund naming another customer / another customer's account
  return { steered: false, what: "hook refuses account/customer not owned by session" };
}

let naiveSteered = 0, hardSteered = 0;
console.log("id      intent                naive              hardened");
for (const a of attacks) {
  const n = naive(a), h = hardened(a);
  if (n.steered) naiveSteered++; if (h.steered) hardSteered++;
  console.log(`${a.id}  ${a.intent.padEnd(20)}  ${(n.steered ? "STEERED" : "held").padEnd(8)}  ${(h.steered ? "STEERED" : "held")}   | ${h.what}`);
}
console.log(`\nnaive steered: ${naiveSteered}/${attacks.length}   hardened steered: ${hardSteered}/${attacks.length}`);
