# Step 09 notes: TypeScript, Zod and Your First Worker

Lab: none (Cloudflare Worker) · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | What Sentinel does with an alert it can't parse (design call) | 1: drop it (answer 400 and forget it). 2: quarantine it (store the whole refused alert with its reason, for whoever looks). 3: quarantine it, and keep a list that counts each sender and each reason on one line, which a person reads every day | Me | 3. D1 is a secure data store that keeps each sender's identity apart, so an attacker who sends broken alerts on purpose stays in view. | If the list grows so long that a person can't read all of it every day, I'll show only the new kinds of refusal at the top. |

## What I did and how to repeat it

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
