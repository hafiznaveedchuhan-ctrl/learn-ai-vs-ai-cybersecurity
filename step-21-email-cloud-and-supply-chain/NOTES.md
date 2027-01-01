# Step 21 notes: Email, Cloud and Supply Chain

Live: https://sentinel-step-NN.<your-subdomain>.workers.dev/mcp   (from step 10)
Lab: lab/up.sh --with phish · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___
Defence video: ___

Done when: mail claiming to be from valmora.lab fails authentication unless genuine; the triage tool ranks the labelled lures well with no real mail blocked; a committed secret is blocked and a leaked one found; cloud keys can do only their job; and a vulnerable dependency and base image are found and fixed.

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | What does the phishing triage do with a "maybe": block, warn, or send to a human? (design call) | 1: aggressive block (low threshold). 2: never auto-block — warn + human review only. 3: tiered — auto-block only a near-certain own-domain spoof, send the "maybe" to a human, warn on low risk. | Me | 3. For a bank, wrongly blocking a real customer email is very costly (they can't reach us), so the bar to BLOCK is high — only a near-certain spoof of our own domain. The genuine "maybe" goes to a human fast, low risk is delivered with a warning. | ___ |

