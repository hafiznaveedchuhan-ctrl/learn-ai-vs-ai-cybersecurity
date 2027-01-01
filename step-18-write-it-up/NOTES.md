# Step 18 notes: Write It Up

Live: https://sentinel-step-NN.<your-subdomain>.workers.dev/mcp   (from step 10)
Lab: lab/up.sh --servers · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___
Defence video: ___   (milestone 3 defence, up to 5 minutes)

Done when: REPORT.md has an executive summary a director can act on, every finding with evidence, CVSS 4.0 and a fix, a retest result for each, and disclosure-letter.md is a letter an owner could act on; milestone 3 findings trace to steps 13–17.

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | How do you rank findings for a board: by technical severity or by business impact? (design call) | 1: technical severity (CVSS base). 2: business impact (money/data/trust), with a CVSS score still shown on every finding. 3: hybrid — score with CVSS 4.0 incl. environmental, headline and order by business impact. | Me | 2. Business impact leads because money, data and trust are all destroyed at once when the wrong system falls; a high CVSS on a worthless box misleads a board. Every finding still carries its severity score for the engineer. | ___ |

