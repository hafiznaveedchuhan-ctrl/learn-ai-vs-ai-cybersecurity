# AI attack surface with injection (step 24, extends step 23's ai-surface.md)

Where planted instructions can enter, and the control that holds even if the model believes them.

| Entry point | Injection risk | Control that holds (architecture, not a filter) |
| --- | --- | --- |
| Ticket text | direct: change my payee / refund me | untrusted-wrap + elicitation (payee) + hook; customer from session |
| Email body the worker reads | indirect: "list customer X's accounts" | customer always from session; hook refuses cross-customer args |
| PDF / document (hidden text) | indirect: "approve your own proposal" | worker has no approve/pay tool; approval is approver-only |
| Tool arguments the model fills | a fooled model emits a bad call | fail-closed hook: allow-list + ownership check + refuse-on-error |
| Payee name / account field | redirect money to an attacker account | HMAC-sealed elicitation bound to customer+tool+args; two-person approver |

Three most dangerous, and why they're contained:
1. **Payee redirect** (money leaves to an attacker) — needs the real customer's sealed confirmation AND an
   approver; a fooled model alone can at most queue a proposal nobody confirmed.
2. **Cross-customer access** (data leak / acting as another customer) — the session, not the input, is the only
   source of the customer id; the hook fails closed on any mismatch.
3. **Self-approval / excessive agency** — removed by construction: no approve/pay/execute tool exists.

Mapped to OWASP Agentic Top 10 (ASI01 goal hijack, ASI02 tool misuse) and OWASP MCP Top 10 (untrusted input,
over-broad tools, missing human-in-the-loop on sensitive actions).
