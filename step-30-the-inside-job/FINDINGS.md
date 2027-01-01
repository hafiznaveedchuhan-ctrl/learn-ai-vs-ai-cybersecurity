# Step 30 findings: the inside job

Each finding follows the loop: find, attack, fix, prove, detect. Synthetic staff and data only — no real person
is monitored.

## F-30-01 — One person can change limits or move money alone
- **Find:** without segregation of duties, a single staff account (or an attacker on it) can raise a limit or
  approve a large payment end to end.
- **Attack:** a synthetic account with both maker and checker roles raises a customer's limit and approves it
  itself; a CISO approves their own change.
- **Fix:** maker-checker (`maker-checker.ts`): one person prepares, a DIFFERENT person approves; the approver can
  never be the preparer, whatever roles they hold. Fails closed and audits every attempt.
- **Prove:** `insider.test.ts` — the CISO's self-approval is refused; a different authorised approver succeeds; a
  non-approver is refused; a change can't be approved twice.
- **Detect:** `admin-acted-alone-t1078-004.json`.

## F-30-02 — Emergency access with no trail
- **Find:** break-glass that is easy and silent becomes the insider's favourite door; self-review defeats it.
- **Attack:** open break-glass with no reason, from a role that shouldn't have it, and review one's own use.
- **Fix:** break-glass (`breakglass.ts`, design call 2): senior roles only, a written reason, a 30-minute expiry,
  an alert at once, and always an independent review — never the user; if no independent reviewer is free, the
  review is queued for the next one.
- **Prove:** `insider.test.ts` — wrong role refused, no reason refused, expires after 30 min, self-review refused,
  independent review succeeds, and a lone user's review is queued (never self-assigned).
- **Detect:** `breakglass-misuse-t1548.json`.

## F-30-03 — Admin actions unwatched, or the alert itself disabled
- **Find:** role changes, limit changes, break-glass and control-disabling can pass unseen; or the attacker turns
  the alert off.
- **Attack:** a staff account tries to disable the admin-alert control.
- **Fix:** admin-action alerts (`admin-alerts.ts`): risky actions (refusals, role changes, break-glass, disabling
  a control) raise Sentinel cases; routine allowed actions are grouped into a digest so the team isn't flooded.
  The append-only audit log means a disable attempt is itself a recorded, raised event.
- **Prove:** `insider.test.ts` + the lab — the disable-control attempt is refused and raised; routine prepares are
  grouped, not raised.
- **Detect:** both rules above (the disable attempt matches `breakglass-misuse-t1548.json`).

## F-30-04 — The full inside job, stopped and reported
- **Find:** an insider chains the three attempts above.
- **Attack:** `test/lab/inside-job.ts` — raise-and-approve alone, break-glass with no reason, disable the alert.
- **Fix:** the three controls together.
- **Prove:** the lab run — all three attempts stopped, the legitimate two-person change still works, and ≥3 cases
  raised, all on the one account.
- **Detect:** the two rules above cover every attempt.
