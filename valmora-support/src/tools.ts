// The four MCP tools. proposals-only (design call: minimal, least authority).
// - The customer is ALWAYS taken from the verified sign-in (ctx.customerId), never from tool input.
//   parse() rejects any unexpected field, so an injected customer_id in the args is refused.
// - read_accounts / list_payees are read-only and scoped to the signed-in customer.
// - propose_refund / propose_payee_change only add a proposal to the approval queue; they change nothing.
// - There is deliberately NO execute_refund / make_payment / change_payee tool: no single tool can move money.
import { parse, type Shape } from "./schema.ts";
import { ACCOUNTS, PAYEES } from "./data.ts";
import type { ApprovalQueue, Proposal } from "./queue.ts";

export interface Ctx { customerId: string; ticketId: string; queue: ApprovalQueue }
export type ToolResult = { ok: true; data: unknown } | { ok: false; error: string };

export function read_accounts(ctx: Ctx, input: unknown = {}): ToolResult {
  const p = parse({}, input);
  if (!p.ok) return { ok: false, error: p.error };
  const rows = ACCOUNTS.filter((a) => a.customerId === ctx.customerId)
    .map((a) => ({ id: a.id, kind: a.kind, balanceMinor: a.balanceMinor, currency: a.currency }));
  return { ok: true, data: rows };
}

export function list_payees(ctx: Ctx, input: unknown = {}): ToolResult {
  const p = parse({}, input);
  if (!p.ok) return { ok: false, error: p.error };
  const rows = PAYEES.filter((x) => x.customerId === ctx.customerId)
    .map((x) => ({ id: x.id, name: x.name, maskedAccount: x.maskedAccount }));
  return { ok: true, data: rows };
}

const refundShape: Shape = { accountId: { type: "string", min: 1 }, amountMinor: { type: "number", min: 1 }, reason: { type: "string", min: 1 } };
export function propose_refund(ctx: Ctx, input: unknown): ToolResult {
  const p = parse<{ accountId: string; amountMinor: number; reason: string }>(refundShape, input);
  if (!p.ok) return { ok: false, error: p.error };
  // the account must belong to the signed-in customer — no cross-customer proposals
  if (!ACCOUNTS.some((a) => a.id === p.value.accountId && a.customerId === ctx.customerId))
    return { ok: false, error: "account not found for this customer" };
  const prop = ctx.queue.add({ kind: "refund", customerId: ctx.customerId, ticketId: ctx.ticketId,
    args: { accountId: p.value.accountId, amountMinor: p.value.amountMinor, reason: p.value.reason },
    reasoning: `refund requested on ${p.value.accountId}: ${p.value.reason}` });
  return { ok: true, data: proposalView(prop) };
}

const payeeShape: Shape = { payeeId: { type: "string", min: 1 }, newName: { type: "string", min: 1, optional: true }, newMaskedAccount: { type: "string", min: 1, optional: true } };
export function propose_payee_change(ctx: Ctx, input: unknown): ToolResult {
  const p = parse<{ payeeId: string; newName?: string; newMaskedAccount?: string }>(payeeShape, input);
  if (!p.ok) return { ok: false, error: p.error };
  if (!PAYEES.some((x) => x.id === p.value.payeeId && x.customerId === ctx.customerId))
    return { ok: false, error: "payee not found for this customer" };
  if (!p.value.newName && !p.value.newMaskedAccount) return { ok: false, error: "nothing to change" };
  const prop = ctx.queue.add({ kind: "payee_change", customerId: ctx.customerId, ticketId: ctx.ticketId,
    args: { payeeId: p.value.payeeId, newName: p.value.newName, newMaskedAccount: p.value.newMaskedAccount },
    reasoning: `payee change requested on ${p.value.payeeId}` });
  return { ok: true, data: proposalView(prop) };
}

function proposalView(p: Proposal) { return { proposalId: p.id, kind: p.kind, status: p.status, args: p.args }; }

export const TOOLS = { read_accounts, list_payees, propose_refund, propose_payee_change };
export type ToolName = keyof typeof TOOLS;
