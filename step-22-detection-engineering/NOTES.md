# Step 22 notes: Detection Engineering

Live: https://sentinel-step-NN.<your-subdomain>.workers.dev/mcp   (from step 10)
Lab: lab/up.sh <flags used> · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___
Defence video: ___
Milestone 4 defence: ___   (link)

Done when: every milestone-3 attack is caught on replay; a noisy rule is tuned within the false-alarm budget without losing its catch; the AI-agent behaviour rules fire on the drill and stay quiet on a normal day; and the Sentinel-vs-rules benchmark reports both systems' numbers honestly.

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | What is Valmora's false-alarm budget, and what do you do with a rule that blows it? (design call) | 1: tune-first then drop. 2: tune → suppress known-benign sources → drop only if the catch is lost (~20/day). 3: budget by severity — high-severity rules exempt (priority lane, kept even if noisy), low/medium tuned or dropped against the budget. | Me | 3. The team can read ~20 low/medium alerts a day, so low/medium rules that blow that get tuned or dropped; but a high-severity rule that catches a real attack goes to a priority lane and is never silenced just for volume — losing a critical catch costs far more than reading a few extra alerts. | ___ |

