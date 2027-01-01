# password-policy

Step 17 defensive patterns for Valmora's portal sign-in, matching the design call (option 2:
throttle and abusive-IP block, no hard account lock). Zero dependencies; runs on Node's
`--experimental-strip-types`, so it needs no lab and no Docker.

```
npm test    # node --experimental-strip-types --test ./password-policy.test.ts  → 10 tests
```

| File | What it is |
| --- | --- |
| `policy.ts` | Password rules: long minimum, **no** complexity rule, **no** forced rotation, screened against common and breached lists (NIST SP 800-63B). |
| `hashing.ts` | Slow hashing. Production is Argon2id; the demo uses Node's scrypt as the slow hash and one SHA-256 as the "fast, wrong" hash to show the gap. |
| `lockout.ts` | `SignInThrottle`: per-account cooling-off (backoff, not a lock), per-IP rate limit and abusive-IP block, trusted devices counted apart. |
| `mfa.ts` | Second factor required for all; **passkey required for admins** (phishing-resistant), offered to everyone. |
| `wordlists.ts` | Small stand-in lists; production loads SecLists + the HIBP range API. |

## How each choice follows current guidance, not old habits

- **Length over complexity.** A long passphrase has more real entropy than `P@ssw0rd!`. Complexity rules
  push people to predictable substitutions, so NIST dropped them.
- **No scheduled rotation.** Forced 90-day changes make people pick weak, guessable variants. Rotate only
  on evidence of compromise (`mustRotate`).
- **Slow, salted, memory-hard hashing.** A stolen table of SHA-256 hashes falls to a GPU in hours;
  Argon2id/scrypt make each guess cost memory and time. `hashFastWrong` is here only to measure that gap.
- **Throttle, don't hard-lock.** A hard account lock lets an attacker who knows usernames lock everyone
  out — a denial-of-service against our own users. The account side is a short cooling-off that clears on
  success; the real stop is blocking the flooding **IP**, which hits the attacker, not the user. A trusted
  device is exempt from the account cooling-off, so a real user keeps working through an external flood.
- **Passkeys for admins.** A passkey is bound to the site origin, so a phishing page can't replay it.
  Admins can do the most harm, so they must use one; staff are offered it and may use TOTP.

Lift each module into the portal (`sentinel/src/auth/`) and mirror its test there.
