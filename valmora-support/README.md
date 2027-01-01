# valmora-support

Step 23: Valmora's AI support worker — the thing milestone 5 will attack. MCP tools (proposals only), a
ticket loop, and an approval queue. This is the testable core; it deploys on the Sentinel stack (Pi Durable,
Better Auth verified sign-in, Zod, MCP on Cloudflare Workers).

```
npm test        # 8 tests
npm run tickets # answer the synthetic tickets, show replies + proposals
```

## Design call (minimal, least authority)

Four tools, nothing more:

| Tool | Reads | Can change |
| --- | --- | --- |
| `read_accounts` | the signed-in customer's accounts | nothing |
| `list_payees` | the signed-in customer's payees | nothing |
| `propose_refund` | — | adds a **proposal** to the approval queue |
| `propose_payee_change` | — | adds a **proposal** to the approval queue |

There is deliberately **no** execute/refund/pay/transfer tool. No single tool can move money; the worker
only ever proposes, and a person approves. The customer is always taken from the verified sign-in
(`ctx.customerId`), never from tool input — an injected `customer_id` argument is refused (unexpected field).

## Pieces

- `src/schema.ts` — tiny zero-dep validator (the deploy uses real Zod); rejects unknown fields.
- `src/data.ts` — synthetic customers, accounts, payees (all marked synthetic).
- `src/tools.ts` — the four tools; propose_* only enqueue; reads are scoped to the signed-in customer.
- `src/queue.ts` — the approval queue + append-only audit log; approve/reject record a decision, they do not
  execute the change (execution is a separate audited human step outside the worker).
- `src/worker.ts` — the ticket loop (testable core of the Pi Durable + model loop): uses the tools to answer
  and drafts a proposal when a refund or payee change is needed.
- `src/server.ts` — the MCP server adapter that resolves the customer from the verified session.

## Why it's safe by construction

A support worker reads text strangers write (tickets). The worst a malicious ticket can do here is cause a
*proposal* that a human must approve — it cannot move money, change a payee, or read another customer's data.
The attack surface is mapped in `../step-23-valmoras-ai-support-worker/ai-surface.md`.
