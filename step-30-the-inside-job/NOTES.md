# Step 30 — the inside job

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | Who may use break-glass, for how long, and who reviews it afterwards? | (1) wide: any staff role, 60-minute window, self-review allowed if no one else is free — easy in an emergency but self-review defeats the control; (2) scoped + always independent review: senior roles only (CISO / ops-lead / deputy), 30-minute window, a written reason, an alert at once, and the review is always by a DIFFERENT person — never the user; if no independent reviewer is free the review is queued for the next one; (3) tight: only the CISO, a 15-minute window, a written reason, and two-person approval even for break-glass | **Option 2.** Break-glass is for senior roles only, lasts 30 minutes, needs a written reason, alerts at once, and is always reviewed by someone other than the user. The sharp question — what if the user is also the reviewer? — is answered directly: self-review is refused, and when no independent reviewer is free the review is queued for the next one rather than self-assigned, so one person can never both use and clear their own emergency access. Option 1's self-review is exactly the hole an insider uses. Option 3's two-person break-glass defeats the point of break-glass: an emergency needs one person to act fast, with the second person reviewing after, not blocking during. |

## Scope of this session

Built the insider controls on top of the milestone work, as runnable TypeScript (Node `--experimental-strip-types`,
zero new dependencies):

- **Roles & segregation of duties** (`insider/src/roles.ts`): who may prepare, approve, or use break-glass, by the
  same role names the live worker uses with Better Auth.
- **Append-only audit log** (`insider/src/audit.ts`): every powerful action, including refusals and a
  control-disable attempt.
- **Maker-checker** (`insider/src/maker-checker.ts`): one prepares, a different person approves; the approver can
  never be the preparer, whatever roles they hold (a CISO can't approve their own change).
- **Break-glass** (`insider/src/breakglass.ts`): design call 2 — senior roles only, written reason, 30-minute
  expiry, alert at once, always an independent review (queued if none is free, never self).
- **Admin-action alerts** (`insider/src/admin-alerts.ts`): risky actions raise Sentinel cases; routine ones are
  grouped into a digest.
- **Inside-job attack** (`insider/test/lab/inside-job.ts`): a synthetic staff account tries all three; each stopped
  and recorded.
- **Detection rules**: `detections/wazuh/admin-acted-alone-t1078-004.json`,
  `detections/wazuh/breakglass-misuse-t1548.json`.
- **Tests** (`insider/test/insider.test.ts`, 10 tests): maker-checker (CISO self-approve refused, different
  approver ok, non-approver refused, no double approval), break-glass (role, reason, 30-min expiry, self-review
  refused, independent review, queued when alone), admin alerts (risky raised, routine grouped), and the inside job.

### Evidence (runnable here)
- `node --experimental-strip-types insider/test/run.ts`:
  - a CISO cannot approve their own change; a different approver can;
  - break-glass refuses no-reason, opens with an independent reviewer, expires after 30 min, refuses self-review,
    accepts an independent review;
  - the inside job's three attempts are all stopped, the legitimate two-person change works, and 3 cases are raised
    with routine actions grouped into a digest.
- `node --experimental-strip-types --test insider/test/insider.test.ts`: 10 tests, 10 pass.

### What is not done here (needs the lab / his laptop)
- Wiring maker-checker and break-glass into the live Sentinel + support worker with Better Auth roles, and the
  admin-action cases on the live audit log (instructions 3-6).
- Instruction 7 (Go maker-checker) is optional / Go, not built here.
- Instruction 8 (Raider inside-job drill) not built; Raider is not built.

## Reflection

(left for Naveed — instruction 11, written with AI closed)

## Practice

(left for Naveed — 10 practice questions, AI closed)

## AI-closed check

(left for Naveed — instruction 9)

## Submission

- [ ] (his) reflection, AI-closed check, hours, milestone 6 defence link, tag `step-30-done`
