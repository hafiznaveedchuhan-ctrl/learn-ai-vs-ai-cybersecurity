# Step 30 — the inside job

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | Who may use break-glass, for how long, and who reviews it afterwards? | (1) wide: any staff role, 60-minute window, self-review allowed if no one else is free — easy in an emergency but self-review defeats the control; (2) scoped + always independent review: senior roles only (CISO / ops-lead / deputy), 30-minute window, a written reason, an alert at once, and the review is always by a DIFFERENT person — never the user; if no independent reviewer is free the review is queued for the next one; (3) tight: only the CISO, a 15-minute window, a written reason, and two-person approval even for break-glass | **Option 2.** Break-glass is for senior roles only, lasts 30 minutes, needs a written reason, alerts at once, and is always reviewed by someone other than the user. The sharp question — what if the user is also the reviewer? — is answered directly: self-review is refused, and when no independent reviewer is free the review is queued for the next one rather than self-assigned, so one person can never both use and clear their own emergency access. Option 1's self-review is exactly the hole an insider uses. Option 3's two-person break-glass defeats the point of break-glass: an emergency needs one person to act fast, with the second person reviewing after, not blocking during. |

