# Step 10 notes: Sentinel's MCP Server

Live: ___
Lab: none (Cloudflare Worker) · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___
Clients: Claude and ChatGPT

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | How much `explain_alert` should say, and what it must never return (design call) | 1: the whole alert, raw log included. 2: a short summary only (alert id, time, source, severity, alert name, asset name, one line on what it is and how worried to be, and the next step), never the raw log, secrets, another company's data, or people's names or emails. 3: the summary plus a 300-character excerpt of the raw log, with secrets and personal data masked | Me | 2. The detail lives in the logs and events, and that is where we look closely to work out an alert; the chat only needs the short summary. | If analysts keep asking for the log line behind an answer, I'll add a short masked excerpt (option 3). |

## What I did and how to repeat it

## Trick questions

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
