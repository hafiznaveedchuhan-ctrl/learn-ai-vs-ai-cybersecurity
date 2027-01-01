# otp — OTP done right (step 28)

An OTP service for synthetic Valmora transfers. The code is a confirmation of one amount to one payee, not just
a number, so a relay can't reuse it.

- `src/config.ts` — the policy: 6-digit code, 4-minute expiry, 3-attempt lock, 48h cool-off after a SIM/device
  change (new payees capped at 40,000, large transfers held).
- `src/otp.ts` — `OtpService`: a code from `crypto.randomInt`, bound to the transfer (amount + payee) via an
  HMAC hash (only the hash is stored), compared with `timingSafeEqual`; the message shows the amount and the
  payee's last four; single-use, expiry, attempt lock.
- `src/cooloff.ts` — `coolOffGuard`: during the 48h after a SIM/device change, payees added since the change are
  capped and large transfers held; older payees keep their normal limit.
- `test/lab/fake-support-bot.ts` — LAB ONLY: a fake support bot relays a code from a scripted synthetic
  customer. Shows the old unbound OTP relayed and the new bound OTP defeating it.
- `test/run.ts` — end-to-end demo. `test/otp.test.ts` — 13 tests.

Run: `node --experimental-strip-types otp/test/run.ts`
Test: `node --experimental-strip-types --test otp/test/otp.test.ts`

Synthetic data only; no code is ever sent to a real phone. Detection rules are in
`detections/wazuh/otp-wrong-payee-t1111.json` and `detections/wazuh/new-payee-after-sim-change-t1451.json`.

Not here (lab / his laptop): wiring the rules as live Sentinel cases, and the Go OTP service (instruction 8,
with 50 goroutines racing one code). Passkeys (instruction learn-first) beat OTPs entirely where available.
