# Step 25 — Poisoned memory, tools and models

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | Who may write to the worker's memory, and what can memory never change? | (1) staff-only writes, tickets write nothing, policy only in code; (2) any source writes but with provenance — only trusted sources set policy, untrusted are facts-only and can't change limits/rules, poison found by provenance audit; (3) tiered: customers add own-account facts, staff add policy with approval, hard money limits are code constants | **Option 2, folding in 3's hard-limit idea.** Every note carries provenance (source, author, trust). Untrusted sources (ticket, customer) add facts only — they can never set policy or change an approval rule. Policy comes only from a trusted source with an approver. And the hard money limits live in code as constants, not memory, so nothing in memory can loosen them. A month-old poison is found because provenance is auditable: any untrusted note that asserts a rule is flagged. |

