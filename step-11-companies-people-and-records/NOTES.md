# Step 11 notes: Companies, People and Records

Live: ___
Lab: none (Cloudflare Worker, Neon) · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | What each role may do with a case, and whether a CISO can approve their own proposal (design call) | 1: two-person rule: analyst reads, comments and proposes; approver also approves and closes; CISO also changes policy; nobody approves their own proposal, the CISO included. 2: the same, but the CISO may approve their own proposal in an emergency. 3: strict split: the approver can't propose, and the CISO only changes policy and never approves | Me | 1. An analyst reads every case first, comments and proposes the action, and a second, experienced person approves it, because that experienced review matters more than learning while acting. | If a real emergency can't wait for a second person, I'll add a logged emergency approval for the CISO that someone else reviews afterwards. |

### Role table

| Role | Read | Comment | Propose an action | Approve an action | Close | Change policy |
| --- | --- | --- | --- | --- | --- | --- |
| Analyst | yes | yes | yes | no | no | no |
| Approver | yes | yes | yes | yes, never their own proposal | yes | no |
| CISO | yes | yes | yes | yes, never their own proposal | yes | yes |

## What I did and how to repeat it

## Cross-tenant tests

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
