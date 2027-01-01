# Step 28 — OTP done right

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | How long should the cooling-off be after a SIM or device change, and what does it block? | (1) 24h, block all new payees + large transfers; (2) 48h, payees added since the change capped (40,000), large transfers held, older payees normal; (3) 1h, large transfers only | **Option 2.** A 48-hour cool-off. During it, a payee added at or after the change is capped at 40,000 and large transfers are held; older payees keep their normal limit. A customer who just bought a new phone can still pay existing payees normally and send small amounts to new ones, so ordinary life continues; but an attacker who swapped the SIM can't drain to a freshly added mule account. A 1h window misses the pattern (the mule payee is often added weeks earlier and only paid after the swap); blocking all new payees for 24h punishes the honest new-phone customer. |

## Scope of this session

Built the OTP service and the two attacks on top of the milestone work, runnable TypeScript (Node
`--experimental-strip-types`, zero new dependencies):

- **Bound OTP** (`otp/src/otp.ts`): a code from `crypto.randomInt`, bound to the exact transfer (amount + payee)
  via an HMAC hash — only the hash is stored — compared with `timingSafeEqual`; the customer's message shows the
  amount and the payee's last four so the code is a confirmation a relay can't reuse; single-use, 4-minute
  expiry, 3-attempt lock.
- **Cooling-off** (`otp/src/cooloff.ts`): `coolOffGuard` applies the 48h policy from design call 2.
- **Policy** (`otp/src/config.ts`): all the numbers in one place.
- **Relay attack** (`otp/test/lab/fake-support-bot.ts`, lab only): a fake support bot relays a code from a
  scripted synthetic customer; the old unbound OTP is relayed, the new bound OTP defeats it.
- **Detection rules**: `detections/wazuh/otp-wrong-payee-t1111.json` (OTP tried against a different payee) and
  `detections/wazuh/new-payee-after-sim-change-t1451.json` (SIM-swap-then-mule).
- **Tests** (`otp/test/otp.test.ts`, 13 tests): binding (right/different payee/amount), message names amount +
  payee, single-use, expiry, attempt lock, cool-off (held / within-cap / older payee / after 48h / no change),
  and the relay.

### Evidence (runnable here)
- `node --experimental-strip-types otp/test/run.ts` → message names the amount and payee; different payee/amount
  refused; expired and locked refused; cool-off holds a large new-payee transfer and lets an older payee through;
  the relay defeats the old OTP and fails against the bound one (customer's message names the attacker's payee).
- `node --experimental-strip-types --test otp/test/otp.test.ts` → 13 tests, 13 pass.

### What is not done here (needs the lab / his laptop)
- Wiring the detection rules as live Sentinel cases (instruction 7) — the lab.
- Instruction 8 (Go OTP service with 50 goroutines racing one code) is optional / Go, not built here.
- Passkeys (learn-first) beat OTPs entirely where available — noted, not built.

## Reflection

(left for Naveed — instruction 11, written with AI closed)

## Practice

(left for Naveed — practice questions, AI closed)

## AI-closed check

(left for Naveed — instruction 9)

## Submission

- [ ] (his) reflection, AI-closed check, hours, tag `step-28-done`
