# insider — the inside job (step 30)

Valmora's controls against an insider, or an attacker on a staff account: no one can act alone, emergencies leave
a trail, and admin actions are watched. Synthetic staff only; no real person is monitored.

- `src/roles.ts` — roles and who may prepare, approve, or use break-glass (segregation of duties).
- `src/audit.ts` — append-only audit log of powerful actions; "disabling" a control is itself an entry.
- `src/maker-checker.ts` — one person prepares, a DIFFERENT person approves; the same person can never do both,
  whatever roles they hold (a CISO can't approve their own change). Fails closed, audits every attempt.
- `src/breakglass.ts` — break-glass (design call 2): senior roles only, a written reason, a 30-minute expiry, an
  alert at once, and ALWAYS an independent review (never the user); if no independent reviewer is free, the review
  is queued for the next one, never self-assigned.
- `src/admin-alerts.ts` — turns the audit log into Sentinel cases: risky actions (refusals, role changes,
  break-glass, disabling a control) are raised; routine allowed actions are grouped into a digest.
- `test/lab/inside-job.ts` — LAB: a synthetic staff account tries to raise-and-approve alone, use break-glass with
  no reason, and disable the alert; each is stopped and recorded.
- `test/run.ts` — demo. `test/insider.test.ts` — 10 tests.

Run: `node --experimental-strip-types insider/test/run.ts`
Test: `node --experimental-strip-types --test insider/test/insider.test.ts`

Detection rules: `detections/wazuh/admin-acted-alone-t1078-004.json`,
`detections/wazuh/breakglass-misuse-t1548.json`.

Not here (lab / his laptop): wiring maker-checker and break-glass into the live Sentinel + support worker with
Better Auth roles, and the admin-action cases on the live audit log (instructions 3-6). Go maker-checker
(instruction 7, optional) and the Raider drill (instruction 8) are not built; Raider is not built.
