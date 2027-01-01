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

## Scope of this session

Built the defensive parts here: the fix pattern and a passing test for each class, the WAF rules, and the
`FINDINGS.md` scaffold. The live scans and exploits (instructions 3, 4) are laptop steps — this cloud session has
no Docker, so Juice Shop, the portal and Kali don't run. The Raider drill (instruction 10) is not done: Raider,
the autonomous attack agent, was not built.

## What I did and how to repeat it

- **Fixes with tests (`tools/secure-patterns/`):** `npm test` — six tests, each showing the broken pattern failing
  and the fix passing. Injection (parameterised query + Zod), broken access control (server-side ownership check),
  XSS (output encoding + CSP). Lift each into the portal and mirror its test there.
- **WAF (`lab/configs/waf/valmora-portal.conf` + README):** ModSecurity virtual patches after the OWASP CRS, per
  my design call (firewall first, then code). Rules for injection on login/search, IDOR on `/api/accounts`, and
  script payloads, plus an alert if the CSP goes missing.
- **Findings (`FINDINGS.md`):** the three classes with the five-part loop, to fill from the laptop scans.

## Why each fix is the fix (not the look-alike)

- **Injection:** parameterising tells the database "this is data", so the input never hits the SQL parser. Escaping
  tries to clean the input and always misses one encoding.
- **Access control:** the check belongs on the server, on the session it trusts. Hiding a link only hides it — the
  attacker sends the request directly and changes the id.
- **XSS:** encode on output so text stays text, and set a CSP so an inline script won't run. Input filtering can't
  enumerate every payload shape.

## Firewall: what it protects while the code is broken, and what gets past

See `lab/configs/waf/README.md`. In short: rule 9000101 covers the two fields an attacker hits first, 9000201
flags a path id that differs from the session, 9000301 blocks obvious script payloads; each can be bypassed
through a path the edge can't see, which is why the code fix is the primary control.

## AI-closed check

_Laptop step: read a web access log with AI closed, point out the injection and the XSS request, say what each
tried to do. Record what you ran, what you found, how long it took._
