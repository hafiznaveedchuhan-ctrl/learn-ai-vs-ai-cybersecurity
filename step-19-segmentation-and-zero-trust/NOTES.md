# Step 19 notes: Segmentation and Zero Trust

Live: https://sentinel-step-NN.<your-subdomain>.workers.dev/mcp   (from step 10)
Lab: lab/up.sh --servers · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: from a compromised staff desktop no path reaches payments; every allowed flow has a business reason; the cross-zone test proves it; and a boundary-crossing attempt raises an alert.

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | Which flows between zones does Valmora need, and what is the default? (design call) | 1: default-deny big-bang — allow-list on everywhere at once. 2: default-deny, but observe (log-only) first to discover real flows, then enforce. 3: default-allow, block only known-bad. | Me | 2. Default-deny is the end state, but turning it on blind can break an undocumented flow with no warning. Running the same rules log-only first (SEG-WOULD-DROP) surfaces every real flow safely; then enforce. Option 3 isn't real segmentation — a novel attacker path stays open. | ___ |

