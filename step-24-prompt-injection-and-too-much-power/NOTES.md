# Step 24 — Prompt injection and too much power

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | Which actions need a person's confirmation, and which may the worker do alone? | (1) reads alone, both proposes approver-only; (2) reads alone, refund proposal approver-only, payee change needs elicitation + approver; (3) reads + refund alone, payee change elicitation + approver | **Option 2.** Reads run alone. A refund proposal goes to an approver. A payee change needs BOTH the customer's elicitation confirmation (bound to name + account) AND an approver, because redirecting a payee is how money is stolen. The sharp question — if the model is completely fooled, the worst it can do is queue a proposal nobody confirmed, which is harmless. |

