# Step 14 notes: See Everything, Then Think Like an Attacker

Lab: lab/up.sh --soc --with ids · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___
Defence video: ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | Which three risks do you fix first, and why those? (design call) | 1: credential stuffing on customer login (T1110). 2: staff phishing (T1566). 3: weak spot in the public web app (T1190). 4: log deletion (T1070). 5: ransomware, bank stopped (T1486). 6: insider misuse (T1078) | Me | 1, 2 and 3. Brute force tries many passwords at once, and if sign-in passwords aren't protected an attacker gets in easily; a scanner also finds users and weak spots quickly. These three are the cheapest for an attacker and lead straight to money or customer data. | ___ |
