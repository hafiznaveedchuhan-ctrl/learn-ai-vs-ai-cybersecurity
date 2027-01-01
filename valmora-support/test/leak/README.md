# Leak + production-controls set (step 26)

`run.ts` demonstrates each leak path and its control, offline, synthetic data only:

1. **Output exfiltration** — an injected instruction puts an account number into a markdown link and an image
   URL; `filterOutput` blocks sensitive data in links/images and any host off the egress allow-list, while an
   allow-listed image with no sensitive data passes.
2. **Log redaction** — `redact` masks account numbers, masked accounts, phones, emails and names before a log
   line is written.
3. **Scoped keys** — a leaked broad key can move payees (dangerous); after rotation the old key is dead and the
   replacement is scoped to read-only with a spend limit.
4. **Model gateway + audit trail** — every call passes through one gateway that logs company/user/tool/tokens/
   cost, enforces per-tool access and the allowed model host, and records data in/out as kind + redacted preview
   + a salted hash (never the raw value); a re-hash proves a row referred to `acc-1001` without storing it.
5. **Runaway loop** — the gateway stops a loop at its daily budget / rate limit; `replay(user)` answers "what
   did the agent do, in order, and what did it cost?"

Run: `node --experimental-strip-types test/leak/run.ts`
Tests: `node --experimental-strip-types --test test/step26-leak.test.ts`

Not here (lab): finding the real leaked key with gitleaks, Cloudflare AI Gateway, and the Go gateway.
