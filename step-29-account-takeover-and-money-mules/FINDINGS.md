# Step 29 findings: account takeover and money mules

Each finding follows the loop: find, attack, fix, prove, detect. Synthetic data only — no real accounts, money
or traffic; the takeover is a synthetic log replayed into the detector, never sent from many addresses.

## F-29-01 — Large-scale account takeover defeats per-login checks
- **Find:** 6,000 login attempts from different addresses against 250 accounts. Each address tries once, so each
  login looks normal and a per-login check misses the pattern.
- **Attack:** replay `takeover-replay.jsonl` — failures from thousands of addresses, then 35 successes from
  brand-new devices with the OTP relayed.
- **Fix:** risk signals that look across accounts, devices and time (`risk.ts`): velocity per account, new
  device, success after repeated failures, OTP relayed, impossible travel. A login at/above the case threshold
  opens a case.
- **Prove:** `fraud.test.ts` — the high-risk login (new device + OTP relayed + post-failure) scores ≥5; a normal
  known-device login scores 0; the replay raises the first case at 02:07:52, ~8 minutes after the attack began,
  and names all 35 taken-over accounts.
- **Detect:** `account-takeover-burst-t1110-t1078.json`.

## F-29-02 — Stolen money leaves before any report is written
- **Find:** once an account is taken, it adds a new payee and sends three transfers within ~2 minutes; money at
  a mule moves again in minutes.
- **Attack:** the 105 attack transfers in the replay, to mule and wallet accounts.
- **Fix:** the new-payee 24h wait + a hold-and-review queue (`holdqueue.ts`). Design call 2: hold when TWO
  signals combine (new payee + risky login, or new payee + large amount). An approver releases or blocks.
- **Prove:** `fraud.test.ts` + the replay — all 105 attack transfers held before any money left, 0 passed; an
  honest new payee from the usual phone (one signal) is not held; an approver can release or block.
- **Detect:** the hold queue itself is the control; its audit log records every hold, release and block.

## F-29-03 — Money fans out to many mule accounts
- **Find:** stolen money spreads from many taken accounts into a smaller set of mules and wallets.
- **Attack:** the fan-out in the replay — 35 accounts paying 37 mule/wallet accounts.
- **Fix:** the fan-out query (`mule-query.ts`, and `sql/mule-fanout.sql` for Neon under RLS): receiving accounts
  ranked by distinct senders in a window.
- **Prove:** `fraud.test.ts` — the query finds an account paid by many senders and ignores a one-sender friend;
  on the replay it names 26 mule/wallet accounts (those paid by 2+ accounts in the window).
- **Detect:** `mule-fanout-t1078.json`.

## F-29-04 — False positives would sink the defence
- **Find:** a rule that holds on one signal (e.g. every new payee) delays too many honest customers; reviewers
  drown and real fraud hides in the noise.
- **Fix:** the combine-signals rule (2+ signals) from design call 2.
- **Prove:** `fraud.test.ts` — 66 honest transfers (known payees, and genuine new payees from usual phones) give
  0 holds; the takeover still gives 105 holds. Honest-held stays at 0, within the design call.
- **Detect:** tracked as a tuning metric (honest customers held) in the replay output and `NOTES.md`.
