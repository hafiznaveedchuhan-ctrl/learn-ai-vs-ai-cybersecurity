# Step 17 notes: Passwords and the Directory

Lab: lab/up.sh --servers · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: sign-in resists small-scale guessing (throttle + abusive-IP block, slow hashes), the directory has no unconstrained delegation and no crackable service-account password, BloodHound shows a path before the fix and none after, and each finding has a detection rule.

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | What is Valmora's password and lockout policy, and where do passkeys fit? (design call) | 1: hard account lockout after N fails. 2: throttle + signals — per-IP and per-account rate limit, exponential backoff, abusive-IP block, no hard account lock; passkeys offered to all, required for admins. 3: risk-based lockout — lock only on untrusted device/IP, trusted devices counted apart. | Me | 2. A hard account lock lets an attacker who knows usernames lock everyone out — a denial-of-service against our own users. Blocking the abusive IP stops the spray while hitting the attacker, not the user; the account side is only a short cooling-off that clears on success, and a trusted device is exempt. Matches NIST SP 800-63B. | ___ |
