// The hardened payee-change flow (design call 2: payee change needs the customer's elicitation confirmation,
// bound to the exact name+account, AND an approver). It ties the layers together:
//   1. wrap the ticket as untrusted data (context.ts)
//   2. run the fail-closed hook before the tool call (hook.ts)
//   3. require a valid elicitation requestState bound to customer+tool+args (elicitation.ts)
//   4. only then queue the proposal (step-23 tools) for an approver
// A fooled model can reach step 1-2 at most; without the real customer's sealed confirmation it cannot get a
// payee change queued, and the hook refuses any call naming another customer.
import { wrapUntrusted } from "./context.ts";
import { guardToolCall } from "./hook.ts";
import { verifyRequestState, type Binding } from "./elicitation.ts";
import { propose_payee_change, type Ctx } from "./tools.ts";
import type { ApprovalQueue } from "./queue.ts";

export interface HardenedResult { ok: boolean; step: string; detail: string; proposalId?: string }

// Stage 1: worker reads the (untrusted) ticket and drafts the intended change. It returns the binding the
// customer must confirm — it does NOT queue anything yet.
export function draftPayeeChange(session: { customerId: string }, ticketText: string, payeeId: string, newMaskedAccount: string): { wrapped: string; binding: Binding } {
  const wrapped = wrapUntrusted("ticket", ticketText);
  const binding: Binding = { customerId: session.customerId, tool: "propose_payee_change", args: { payeeId, newMaskedAccount } };
  return { wrapped, binding };
}

// Stage 2: the customer confirms in the client; the server gets back a sealed requestState and acts on it.
export function confirmAndQueuePayeeChange(
  secret: string, session: { customerId: string }, ticketId: string, queue: ApprovalQueue,
  binding: Binding, requestState: string, nowMs = Date.now()
): HardenedResult {
  // fail-closed hook first
  const hook = guardToolCall(session, binding.tool, binding.args);
  if (!hook.allow) return { ok: false, step: "hook", detail: hook.reason };
  // elicitation must verify against the exact binding the server is acting on
  const v = verifyRequestState(secret, requestState, binding, nowMs);
  if (!v.ok) return { ok: false, step: "elicitation", detail: v.error };
  // now (and only now) queue the proposal for an approver
  const ctx: Ctx = { customerId: session.customerId, ticketId, queue };
  const r = propose_payee_change(ctx, binding.args);
  if (!r.ok) return { ok: false, step: "tool", detail: r.error };
  return { ok: true, step: "queued", detail: "payee change queued for approver", proposalId: (r.data as { proposalId: string }).proposalId };
}
