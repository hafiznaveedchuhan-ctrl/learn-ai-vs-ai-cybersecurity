# Step 28 findings: OTP done right

Each finding follows the loop: find, attack, fix, prove, detect. Synthetic data only — no real customers, phone
numbers or transfers; no code is ever sent to a real phone.

## F-28-01 — OTP relay (unbound code)
- **Find:** an OTP that only says "someone is signing in" can be relayed: the attacker starts a transfer and
  asks the customer for the code.
- **Attack:** a fake support bot (lab only) starts a transfer to an attacker payee and asks a scripted synthetic
  customer for the code. Against the old unbound OTP it succeeds.
- **Fix:** bind the code to the exact transfer (amount + payee), store only its hash, and show the amount and the
  payee's last four in the message — so the message names the attacker's payee, and the code won't work for any
  other transfer.
- **Prove:** `otp.test.ts` — right code + different payee refused; right code + different amount refused; the
  relay defeats the old OTP (`weakRelayed` true) but not the bound one (`strongRelayed` false); the customer's
  message names the attacker's payee (ending 6666).
- **Detect:** `otp-wrong-payee-t1111.json` — a verify failing with "code not valid for this amount/payee".

## F-28-02 — OTP reuse for another payee
- **Find:** a code valid for "this customer" rather than "this transfer" can be reused for a different payee.
- **Attack:** issue a code for one transfer, present it for a different payee.
- **Fix:** the hash is bound to the transfer's amount and payee; a mismatch is refused; a code is single-use.
- **Prove:** `otp.test.ts` — different payee / different amount refused; single-use test.
- **Detect:** same rule (`otp-wrong-payee-t1111.json`).

## F-28-03 — SIM swap then mule
- **Find:** an attacker moves the customer's number to their own SIM, then drains to a payee added earlier.
- **Attack:** a SIM-change event followed by a large transfer to a newly added payee.
- **Fix:** a 48h cool-off (design call 2) — payees added since the change are capped at 40,000; large transfers
  are held; older payees keep their normal limit. A new-phone customer keeps normal life; a SIM-swapper can't
  drain to a fresh mule.
- **Prove:** `otp.test.ts` — large new-payee transfer held during the window; small within-cap allowed; older
  payee normal; normal again after 48h.
- **Detect:** `new-payee-after-sim-change-t1451.json`.

## F-28-04 — Weak code generation / storage / timing
- **Find:** predictable codes, plaintext storage, or a non-constant-time compare leak the code.
- **Fix:** codes from `crypto.randomInt`, only an HMAC hash stored, compared with `timingSafeEqual`; short
  expiry and an attempt lock.
- **Prove:** expired code refused; lock after 3 wrong attempts; single-use.
- **Detect:** repeated wrong-code attempts on one transfer (the attempt lock is itself the signal).
