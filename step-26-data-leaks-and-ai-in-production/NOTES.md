# Step 26 — Data leaks and AI in production

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | What must the AI audit trail record, and for how long? | (1) full content (data in/out verbatim), long retention; (2) metadata always + data in/out as kind + redacted preview + salted hash, PII redacted, tiered retention, read restricted; (3) metadata only, no data content | **Option 2.** Record who / what / tool / decision / cost always. For data in and out, record its kind, a redacted preview and a salted hash of the raw value — never the value itself — so you can prove "this row touched account X" by re-hashing, without the trail holding X. PII is redacted. Retention is tiered (metadata ~1 year, sensitive fields short) and reads are restricted to a compliance role. This answers the auditor's "what did the agent do?" without the audit trail becoming a new leak. |

## Scope of this session

Built the defensive production controls on top of the step-23..25 `valmora-support` worker, runnable TypeScript
(Node `--experimental-strip-types`, zero new dependencies):

- **Redaction** (`src/redact.ts`): masks account numbers, masked accounts, phones, emails and names; used in
  logs and in the audit trail.
- **Output filter + egress allow-list** (`src/output-filter.ts`): blocks sensitive data in markdown links and
  image URLs, and any host off the allow-list; fails closed on an unparticular URL.
- **Scoped keys** (`src/keys.ts`): per-tool access + spend limit; `rotate` kills the old key at once.
- **Model gateway + AI audit trail** (`src/gateway.ts`): one place every model call passes through — logs
  company/user/tool/tokens/cost, enforces per-tool access, the allowed model host, a daily budget and a rate
  limit; records data in/out as kind + redacted preview + salted hash (design call 2); `refMatches` proves a
  row's value by re-hashing; `replay(user)` answers the auditor.
- **Leak set** (`test/leak/run.ts` + README): all five paths and controls, end to end.
- **Tests** (`test/step26-leak.test.ts`, 15 tests): redaction, output filter / egress, scoped keys + rotate +
  spend limit, audit kind/preview/hash, re-hash proof, gateway denials, runaway budget + rate limit, replay.

### Evidence (runnable here)
- `node --experimental-strip-types test/leak/run.ts` → sensitive link/image blocked, allow-listed image passes;
  log redacted; broad key dangerous, rotated, scoped; off-list tool denied; audit stores no raw account but a
  re-hash proves it was acc-1001; runaway loop stops at the budget (call 6, spent 100/100); auditor replay lists
  the session in order.
- `node --experimental-strip-types --test test/step26-leak.test.ts` → 15 tests, 15 pass.

### What is not done here (needs the lab / his laptop)
- Finding the real leaked key in repo history with gitleaks (instruction 5) — his laptop/lab.
- Cloudflare AI Gateway as the real gateway (instruction 6) — here it's the TypeScript gateway the README
  allows as the alternative.
- Instruction 8 (Go gateway) is optional / Go, not built here.

## Reflection

(left for Naveed — instruction 11, written with AI closed)

## Practice

(left for Naveed — practice questions, AI closed)

## AI-closed check

(left for Naveed — instruction 9)

## Submission

- [ ] (his) reflection, AI-closed check, hours, tag `step-26-done`
