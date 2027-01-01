# Step 23 notes: Valmora's AI Support Worker

Live: https://valmora-support.<your-subdomain>.workers.dev   (when deployed)
Lab: n/a (Workers/MCP project) · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: the worker answers a synthetic ticket correctly using its tools, a refund becomes a proposal a person approves, and ai-surface.md names every tool, data source and untrusted input with its OWASP risk.

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | Which tools does the support worker really need, and which would be excessive? (design call) | 1: minimal 4, proposals-only (read_accounts, list_payees, propose_refund, propose_payee_change), customer from verified sign-in. 2: add a direct-action tool for small refunds. 3: add broad read/context tools (read_all_customers, cross-account search, ticket history). | Me | 1. Least authority. The single tool that could move money is a refund/payment executor — so it doesn't exist; propose_refund only queues. A prompt-injected ticket can at worst create a proposal a human must approve, never move money; and reads are scoped to the signed-in customer so one customer can't see another. | ___ |

## Scope of this session

Built the worker here as a testable TypeScript project (no Docker / no live model needed): the four MCP tools
(proposals only), the ticket loop, the approval queue + audit log, the MCP server adapter, synthetic tickets,
8 tests, and ai-surface.md. The live parts are the laptop's: deploying on the Sentinel stack (Pi Durable +
a model choosing tools, Better Auth sign-in, Zod, Cloudflare Workers) and answering tickets with the model in
the loop. Instruction 7 (Go tools) is optional. The worker proposes only; it never moves money.

## What I did and how to repeat it

- **Tools (`valmora-support/src/tools.ts`):** read_accounts, list_payees (read-only, scoped to the signed-in
  customer), propose_refund, propose_payee_change (queue a proposal, change nothing). Customer always from
  the verified session; unexpected args (e.g. an injected customer_id) are refused.
- **Queue (`src/queue.ts`):** approval queue + append-only audit log; approve/reject record a decision and
  execute nothing.
- **Worker (`src/worker.ts`):** the ticket loop — uses the tools to answer, drafts a proposal for a refund or
  payee change. Testable core of the Pi Durable + model loop.
- **Server (`src/server.ts`):** MCP adapter resolving the customer from the verified session.
- **Surface (`ai-surface.md`):** every tool, data source and untrusted input mapped to OWASP Agentic + MCP
  top tens; three most dangerous marked.
- To repeat: `npm test` and `npm run tickets` in `valmora-support/`; to deploy, wire these tools into the
  Sentinel MCP server with Zod and run the worker on Pi Durable with a model.

## Why each choice is the fix

- **Proposals only, no money-mover:** the worst a hijacked ticket achieves is a proposal a human approves.
- **Customer from the verified session:** one customer can never read or act on another's data.
- **Append-only audit:** every proposal and decision is accountable.

## AI-closed check

<instruction 8: which tool an attacker would most want to misuse and what limits it today; what you ran,
what you found, how long it took; no AI help>

## What was stopped

<Claude Code: any scope-guard block. OpenCode: any command refused by target. Or "none">

## Practice

Practice: _ of 10 (...)
Missed: ...

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
