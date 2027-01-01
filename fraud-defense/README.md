# fraud-defense — account takeover and money mules (step 29)

Valmora's defences against a Bank-of-Khyber-style takeover: spot it in minutes, hold the money before it leaves,
and find the mule accounts. Synthetic data only; no real accounts, money or traffic. The takeover is a synthetic
log replayed into the detector, never traffic sent from many addresses.

- `src/risk.ts` — risk signals for each login: velocity per account and per device, new device, success after
  repeated failures, OTP relayed, impossible travel. A baseline (`History`) learns each account's known devices
  and cities from the normal month.
- `src/holdqueue.ts` — the new-payee 24h wait and the hold-and-review queue. Design call 2: a transfer is held
  only when TWO signals combine (new payee + risky login, or new payee + large amount, ...), so one honest new
  payee from the usual phone is not delayed. An approver releases or blocks; every step is audited.
- `src/mule-query.ts` — the fan-out finder (offline mirror of the Neon SQL): receiving accounts ranked by how
  many distinct senders paid them in a window.
- `sql/mule-fanout.sql` — the live Neon query, run under row-level security (his laptop).
- `src/sweep.ts` — Sentinel's sweep: stream of logins + payee-adds + transfers through all of the above, then
  the fan-out query. Reports time to first case, transfers held, mules found, honest customers held.
- `test/samples/transfers-normal.jsonl` — my synthetic honest transfers, to measure false positives. The
  `logins-normal.jsonl` and `takeover-replay.jsonl` are read from the repo's own `sentinel/test/samples/` (not
  duplicated here).
- `test/run.ts` — the replay demo. `test/fraud.test.ts` — 11 tests.

Run: `node --experimental-strip-types fraud-defense/test/run.ts`
Test: `node --experimental-strip-types --test fraud-defense/test/fraud.test.ts`

### Result on the synthetic replay
- First case raised at 02:07:52, ~8 minutes after the attack began (02:00).
- 35 accounts taken over detected (matches the answer key).
- All 105 attack transfers held before any money left; 0 passed.
- Fan-out query named 26 mule/wallet accounts (those paid by 2+ accounts in the window); every transfer to every
  mule was held at transfer time regardless.
- 0 honest transfers held by mistake.

Detection rules: `detections/wazuh/account-takeover-t1110-t1078.json`, `detections/wazuh/mule-fanout-t1078.json`.

Not here (lab / his laptop): wiring the rules as live Sentinel cases and running the fan-out query live on Neon
under RLS (instructions 5-7), the Go login-risk scorer (instruction 8, optional), and the Raider drill
(instruction 9). Raider is not built.
