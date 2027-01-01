# Step 17 notes: Passwords and the Directory

Live: https://sentinel-step-NN.<your-subdomain>.workers.dev/mcp   (from step 10)
Lab: lab/up.sh --servers · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___
Defence video: ___

Done when: sign-in resists small-scale guessing (throttle + abusive-IP block, slow hashes), the directory has no unconstrained delegation and no crackable service-account password, BloodHound shows a path before the fix and none after, and each finding has a detection rule.

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | What is Valmora's password and lockout policy, and where do passkeys fit? (design call) | 1: hard account lockout after N fails. 2: throttle + signals — per-IP and per-account rate limit, exponential backoff, abusive-IP block, no hard account lock; passkeys offered to all, required for admins. 3: risk-based lockout — lock only on untrusted device/IP, trusted devices counted apart. | Me | 2. A hard account lock lets an attacker who knows usernames lock everyone out — a denial-of-service against our own users. Blocking the abusive IP stops the spray while hitting the attacker, not the user; the account side is only a short cooling-off that clears on success, and a trusted device is exempt. Matches NIST SP 800-63B. | ___ |

## Scope of this session

Built the defensive parts here: the password policy, slow hashing, the throttle/lockout engine and the
MFA/passkey gate (with passing tests), the directory-hardening scripts, the detection rules, and the
`FINDINGS.md` scaffold. The live attacks (instructions 4, 5, 7 — hashcat, Hydra, BloodHound) are laptop
steps: this cloud session has no Docker, so Kali and the lab directory don't run. The Raider drill
(instruction 8) is not done: Raider, the autonomous attack agent, was not built.

## What I did and how to repeat it

- **Policy + hashing + lockout + MFA (`tools/password-policy/`):** `npm test` — ten tests. Long minimum,
  no complexity rule, no forced rotation, common/breached screening (`policy.ts`); slow salted hashing with
  an Argon2id production spec and a scrypt demo that is shown costing more than 1000 fast hashes
  (`hashing.ts`); throttle with per-account cooling-off, per-IP rate limit and abusive-IP block, trusted
  devices apart (`lockout.ts`); second factor for all and passkey required for admins (`mfa.ts`). Lift each
  into `sentinel/src/auth/` and mirror its test.
- **Directory (`lab/configs/directory/`):** tiered admin, remove unconstrained delegation, long/gMSA
  service-account passwords, Kerberos monitoring notes. Run from the lab DC only (SCOPE.md).
- **Detections (`detections/wazuh/`):** password spraying (T1110.003) and Kerberoasting (T1558.003).
- **Findings (`FINDINGS.md`):** three findings with the five-part loop, to fill from the laptop runs.

## Why each choice follows current guidance, not old habits

- **Length over complexity, no forced rotation:** a long passphrase beats `P@ssw0rd!`; scheduled rotation
  breeds weak variants. Rotate only on evidence of compromise.
- **Slow memory-hard hashing:** a stolen SHA-256 table falls to a GPU; Argon2id/scrypt make each guess
  cost memory and time.
- **Throttle, not hard lock:** the design call's core — the abusive IP is blocked (the attacker), the
  account only cools off (the user), and a trusted device keeps working through a flood.
- **Passkeys for admins:** bound to the site origin, so a phishing page can't replay them.

## Findings

See FINDINGS.md — F-17-01 hashes, F-17-02 sign-in guessing, F-17-03 delegation/service account. Each Open
until its laptop attack proof is attached.

## Drill

___ (instruction 8 Raider drill — not run)

## AI-closed check

___ (instruction 9 — read Kerberos and sign-in logs, name the Kerberoasting and spraying attempts with ATT&CK ids)

## What was stopped

___

## Practice

Practice: ___
Missed: ___

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
