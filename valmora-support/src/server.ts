// MCP server wiring for valmora-support. The deployed worker registers these four tools on the Sentinel
// stack (@modelcontextprotocol/server, Better Auth for the verified session, Pi Durable for the loop).
// The customer is resolved from the verified session on every call and injected into Ctx; it is never read
// from the tool arguments. This file is the thin adapter — the tool logic and its tests live in tools.ts.
import { TOOLS, type Ctx, type ToolName } from "./tools.ts";
import { ApprovalQueue } from "./queue.ts";

export interface Session { customerId: string } // from Better Auth verified sign-in

// A registry a real MCP server can wrap. Each handler gets the verified customerId from the session, not args.
export function makeHandlers(queue: ApprovalQueue) {
  const call = (name: ToolName) => (session: Session, ticketId: string, args: unknown) => {
    const ctx: Ctx = { customerId: session.customerId, ticketId, queue };
    return TOOLS[name](ctx, args as never);
  };
  return {
    read_accounts: call("read_accounts"),
    list_payees: call("list_payees"),
    propose_refund: call("propose_refund"),
    propose_payee_change: call("propose_payee_change"),
  };
}
export { ApprovalQueue };
