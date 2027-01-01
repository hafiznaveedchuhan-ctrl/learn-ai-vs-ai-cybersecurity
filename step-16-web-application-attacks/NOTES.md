# Step 16 notes: Web Application Attacks

Lab: lab/up.sh --servers · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | Do you fix a hole in the code, at the web firewall, or both, and in what order? (design call) | 1: code only. 2: web firewall only (virtual patch). 3: both, firewall first then code. 4: both, code first then firewall | Me | 3. A modern web firewall is an important security layer and stops an active attack in minutes, so it goes up first as a virtual patch; then the code is fixed properly, because a virtual patch buys time but is not the fix. Firewall-alone only when the code can't be changed (a third-party app). | ___ |
