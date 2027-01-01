# Step 26 — Data leaks and AI in production

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | What must the AI audit trail record, and for how long? | (1) full content (data in/out verbatim), long retention; (2) metadata always + data in/out as kind + redacted preview + salted hash, PII redacted, tiered retention, read restricted; (3) metadata only, no data content | **Option 2.** Record who / what / tool / decision / cost always. For data in and out, record its kind, a redacted preview and a salted hash of the raw value — never the value itself — so you can prove "this row touched account X" by re-hashing, without the trail holding X. PII is redacted. Retention is tiered (metadata ~1 year, sensitive fields short) and reads are restricted to a compliance role. This answers the auditor's "what did the agent do?" without the audit trail becoming a new leak. |

