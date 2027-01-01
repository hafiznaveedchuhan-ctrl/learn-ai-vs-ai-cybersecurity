# Step 17 findings

Passwords and the directory, on Valmora's own lab only. Each finding is closed only with all five parts
of the loop: find, attack, fix, prove, detect.

> Fill the attack proofs from your own laptop runs (hashcat, Hydra, Impacket, BloodHound) against the lab
> targets in `SCOPE.md` only. The fixes, policy and detection rules are built here; lift them in. The live
> attacks aren't runnable in the cloud session (no Docker/Kali); the patterns and rules are.

## F-17-01: Fast, crackable password hashes (credential storage)

- **Find:** the portal/directory stored passwords with a fast hash; weak ones fall in seconds.
- **Attack:** `hashcat` against hashes exported from the lab directory, small wordlist, inside Kali — record how fast weak passwords fall and how a long passphrase resists (`evidence/hashcat-…`).
- **Fix:** slow, salted, memory-hard hashing — Argon2id in production; pattern and scrypt demo in `tools/password-policy/hashing.ts`. Plus the policy in `policy.ts`: long minimum, no complexity rule, no forced rotation, common/breached screening.
- **Prove:** `npm test` in `tools/password-policy/` — the slow hash costs more than 1000 fast hashes; weak/breached passwords are refused.
- **Detect:** n/a at storage; covered downstream by the guessing and spraying rules.
- **Status:** Open until the laptop hashcat run is attached.

## F-17-02: Sign-in open to small-scale guessing (ATT&CK T1110)

- **Find:** the portal login had no rate limit / lockout, so Hydra can guess steadily.
- **Attack:** small, rate-limited `hydra` against the lab portal login only; stop as soon as limits fire (`evidence/hydra-…`).
- **Fix:** `tools/password-policy/lockout.ts` — per-account cooling-off (backoff, not a hard lock), per-IP rate limit and abusive-IP block, trusted devices counted apart (design call: no DoS against our own users). MFA required; passkeys offered, required for admins (`mfa.ts`).
- **Prove:** tests — abusive IP blocked, account cools off then clears on success, a trusted device still works during an external flood.
- **Detect:** `detections/wazuh/password-spray-t1110.json` (many accounts, few tries, one source).
- **Status:** Open until the laptop Hydra run and the Wazuh alert screenshot are attached.

## F-17-03: Unconstrained delegation / weak service-account password (directory)

- **Find:** a service account trusted for unconstrained delegation and/or with a crackable password.
- **Attack:** BloodHound collector against the lab directory shows a path from a normal user to directory admin; Kerberoast a service ticket and crack it offline in Kali (`evidence/bloodhound-before-…`).
- **Fix:** `lab/configs/directory/` — remove unconstrained delegation (`fix-delegation.sh`), long random / gMSA service passwords (`service-accounts.sh`), tiered admin so one desktop login isn't domain admin (`tiered-admin.sh`).
- **Prove:** BloodHound after the fix shows no path to admin (`evidence/bloodhound-after-…`).
- **Detect:** `detections/wazuh/kerberoasting-t1558.json` (service-ticket flood / RC4 downgrade).
- **Status:** Open until before/after BloodHound graphs are attached.
