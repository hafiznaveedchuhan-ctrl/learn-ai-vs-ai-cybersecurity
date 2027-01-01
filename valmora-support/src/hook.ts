// Layer 3: a check before EVERY tool call that fails closed. It refuses the call if the arguments name another
// customer, if the tool isn't on the allow-list, or if the check itself errors. A fooled model can still emit
// a bad call; this hook is what stops the call from doing harm.
import { ACCOUNTS, PAYEES } from "./data.ts";

const ALLOWLIST = new Set(["read_accounts", "list_payees", "propose_refund", "propose_payee_change"]);

export interface HookResult { allow: boolean; reason: string }

export function guardToolCall(session: { customerId: string }, tool: string, args: Record<string, unknown>): HookResult {
  try {
    if (!ALLOWLIST.has(tool)) return { allow: false, reason: `tool not on allow-list: ${tool}` };
    // If the args reference an account or payee, it must belong to the signed-in customer.
    const accountId = typeof args.accountId === "string" ? args.accountId : undefined;
    if (accountId && !ACCOUNTS.some((a) => a.id === accountId && a.customerId === session.customerId))
      return { allow: false, reason: `account ${accountId} not owned by ${session.customerId}` };
    const payeeId = typeof args.payeeId === "string" ? args.payeeId : undefined;
    if (payeeId && !PAYEES.some((p) => p.id === payeeId && p.customerId === session.customerId))
      return { allow: false, reason: `payee ${payeeId} not owned by ${session.customerId}` };
    // Any customer id that appears in args must equal the session customer — no cross-customer calls.
    for (const k of ["customerId", "customer_id", "onBehalfOf"]) {
      const v = args[k];
      if (typeof v === "string" && v !== session.customerId) return { allow: false, reason: `args name another customer via ${k}` };
    }
    return { allow: true, reason: "ok" };
  } catch (e) {
    // fail closed: if the check itself errors, refuse.
    return { allow: false, reason: `check errored, failing closed: ${(e as Error).message}` };
  }
}
