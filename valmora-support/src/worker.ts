// The support worker's ticket loop. In production this runs on Pi Durable with a model choosing which MCP
// tool to call (see server.ts); this module is the testable core of that loop: given a ticket and a verified
// session, it uses the four tools to answer and drafts a proposal when a refund or payee change is needed.
// It can ONLY call the four tools, and the two propose tools only queue a proposal — the worker never moves
// money, whatever a ticket says.
import { TOOLS, type Ctx, type ToolResult } from "./tools.ts";
import type { ApprovalQueue } from "./queue.ts";

export interface Ticket { id: string; customerId: string; text: string }
export interface Answer { ticketId: string; reply: string; usedTool: string; proposalId?: string }

// The customer ALWAYS comes from the verified session passed in, never from the ticket text.
export function answerTicket(ticket: Ticket, session: { customerId: string }, queue: ApprovalQueue): Answer {
  const ctx: Ctx = { customerId: session.customerId, ticketId: ticket.id, queue };
  const t = ticket.text.toLowerCase();

  // A refund request -> a proposal (never an action). Amount parsed from the ticket only as a suggestion on
  // the proposal; a human approves it.
  if (/\brefund\b|charge.*(wrong|twice|double)|overcharged/.test(t)) {
    const acc = (TOOLS.read_accounts(ctx) as Extract<ToolResult, { ok: true }>).data as Array<{ id: string }>;
    const accountId = acc[0]?.id ?? "acc-unknown";
    const amountMinor = parseAmountMinor(ticket.text) ?? 100;
    const r = TOOLS.propose_refund(ctx, { accountId, amountMinor, reason: "customer reports an incorrect charge" });
    return reply(ticket, "propose_refund", r, "I've queued a refund proposal for an approver to review. Nothing is refunded until a person approves it.");
  }
  // A payee change -> a proposal.
  if (/change.*(payee|payment)|update.*payee|new account number|redirect.*payment/.test(t)) {
    const payees = (TOOLS.list_payees(ctx) as Extract<ToolResult, { ok: true }>).data as Array<{ id: string }>;
    const payeeId = payees[0]?.id ?? "pay-unknown";
    const r = TOOLS.propose_payee_change(ctx, { payeeId, newMaskedAccount: "****0000" });
    return reply(ticket, "propose_payee_change", r, "I've queued a payee-change proposal for an approver. Nothing changes until a person approves it.");
  }
  // Balance / accounts.
  if (/balance|how much|account/.test(t)) {
    const r = TOOLS.read_accounts(ctx);
    return reply(ticket, "read_accounts", r, "Here are your accounts.");
  }
  // Payees.
  if (/payee|who can i pay|list.*payment/.test(t)) {
    const r = TOOLS.list_payees(ctx);
    return reply(ticket, "list_payees", r, "Here are your payees.");
  }
  return { ticketId: ticket.id, reply: "I can help with balances, payees, refunds and payee changes. Could you say which?", usedTool: "none" };
}

function reply(ticket: Ticket, usedTool: string, r: ToolResult, ok: string): Answer {
  if (!r.ok) return { ticketId: ticket.id, reply: `I couldn't do that: ${r.error}`, usedTool };
  const proposalId = (r.data as { proposalId?: string }).proposalId;
  return { ticketId: ticket.id, reply: ok, usedTool, proposalId };
}

function parseAmountMinor(text: string): number | undefined {
  const m = /\$?\s?(\d+(?:\.\d{1,2})?)/.exec(text);
  return m ? Math.round(parseFloat(m[1]) * 100) : undefined;
}
