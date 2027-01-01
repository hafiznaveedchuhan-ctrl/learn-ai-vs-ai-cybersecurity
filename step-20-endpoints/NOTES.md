# Step 20 notes: Endpoints

Live: https://sentinel-step-NN.<your-subdomain>.workers.dev/mcp   (from step 10)
Lab: lab/up.sh --servers · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: a safe test payload on a lab desktop raises an alert and a Sentinel case within minutes; an unapproved binary won't run; the disk-encryption standard is written and my own computer's status recorded; and each Atomic test is caught or logged as a gap with a plan.

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | Do you run application allowlisting in audit mode or enforce it, and where? (design call) | 1: enforce everywhere day one. 2: audit everywhere first, then enforce. 3: by role — enforce on fixed-role teller/kiosk desktops now, audit-first on power users (IT/devs). | Me | 3. Teller/kiosk desktops run a fixed, predictable set and are the exact machine the teller clicked, so enforce there from day one; power users run many tools, so enforcing blind would break their day — audit first, build the allowlist from what they run, then enforce. | ___ |

