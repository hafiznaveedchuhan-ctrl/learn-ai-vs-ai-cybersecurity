# Step 29 — account takeover and money mules

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | How long does a new payee wait, and which transfers go to hold-and-review? | (1) strict: 24h wait, hold on ANY one signal (new payee / new device / high velocity / large amount) — catches most but delays many honest customers and drowns the two reviewers; (2) combine signals: 24h wait, hold only when TWO signals combine (new payee + risky login, or new payee + large amount, or impossible-travel/high-velocity) — catches the takeover (its signals stack) while one honest new payee from the usual phone is not delayed; (3) light: 1h wait, hold only large transfers to new payees — fewest honest delays but misses slow mule fan-out | **Option 2.** A new payee waits 24 hours; a transfer is held only when at least two risk signals are present. A takeover account stacks signals (new device, OTP relayed, new payee, fast large transfers), so every attack transfer is held; an honest customer paying one new payee from their usual phone shows only one signal and is not delayed. On the replay this holds all 105 attack transfers with 0 honest transfers held, which keeps the reviewers (a daily cap) from drowning — the real risk with option 1. Option 3's 1-hour wait and large-only rule would let a slow fan-out of small transfers through. |

## Scope of this session

Built the fraud defences on top of the milestone work, as runnable TypeScript (Node `--experimental-strip-types`,
zero new dependencies), run against the bootcamp's own synthetic logs:

- **Risk signals** (`fraud-defense/src/risk.ts`): velocity per account and per device, new device, success after
  repeated failures, OTP relayed, impossible travel (synthetic city coordinates). A baseline learns each
  account's known devices and cities from the normal month.
- **New-payee wait + hold queue** (`fraud-defense/src/holdqueue.ts`): 24h wait on a new payee; hold when two
  signals combine (design call 2); approver release/block; audit log.
- **Fan-out finder** (`fraud-defense/src/mule-query.ts`) and the live Neon query under RLS
  (`fraud-defense/sql/mule-fanout.sql`).
- **Sweep / replay** (`fraud-defense/src/sweep.ts`): streams logins + payee-adds + transfers through all of it,
  then the fan-out query.
- **Detection rules**: `detections/wazuh/account-takeover-t1110-t1078.json`,
  `detections/wazuh/mule-fanout-t1078.json`.
- **Tests** (`fraud-defense/test/fraud.test.ts`, 11 tests): risk scoring (high vs low, impossible travel), the
  combine-signals hold rule (one signal passes, two hold, approver release/block), the fan-out query, and the
  end-to-end replay and honest-customer checks.

### Evidence (runnable here, against the real synthetic logs)
- `node --experimental-strip-types fraud-defense/test/run.ts`:
  - first case raised at 02:07:52, ~8 minutes after the attack began (02:00);
  - 35 accounts taken over detected (matches the answer key);
  - 105 of 105 attack transfers held before any money left, 0 passed;
  - fan-out query named 26 mule/wallet accounts (paid by 2+ accounts in the window);
  - 0 honest transfers held by mistake (66 honest transfers).
- `node --experimental-strip-types --test fraud-defense/test/fraud.test.ts`: 11 tests, 11 pass.

### What is not done here (needs the lab / his laptop)
- Running the fan-out query live on Neon under row-level security (instruction 5) — his Neon.
- Wiring the detection rules as live Sentinel cases and the tuning before/after on the live stack (instr 6-7).
- Instruction 8 (Go login-risk scorer) is optional / Go, not built here.
- Instruction 9 (Raider drill) not built; Raider is not built.

## Reflection

(left for Naveed — instruction 12, written with AI closed)

## Practice

(left for Naveed — 10 practice questions, AI closed)

## AI-closed check

(left for Naveed — instruction 10)

## Submission

- [ ] (his) reflection, AI-closed check, hours, tag `step-29-done`
