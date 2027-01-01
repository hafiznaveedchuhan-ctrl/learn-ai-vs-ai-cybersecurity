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

