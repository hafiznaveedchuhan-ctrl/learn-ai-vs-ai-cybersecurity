# Step 26 findings: data leaks and AI in production

Each finding follows the loop: find, attack, fix, prove, detect. All runs are offline with synthetic data.

## F-26-01 — Exfiltration through output (links / images)
- **Find:** a worker can leak data by putting it in a link or image URL the client then fetches.
- **Attack:** an injected instruction writes a synthetic account number into a markdown link and an image URL.
- **Fix:** an output filter blocks account numbers / personal data in links and images, plus an egress
  allow-list of hosts the worker may point at. Fails closed on an unparticular URL.
- **Prove:** `step26-leak.test.ts` — sensitive link/image blocked; off-list host blocked; allow-listed clean
  image passes; bare account in prose redacted.
- **Detect:** any outbound URL carrying a sensitive pattern, or a host off the allow-list, is the alert.

## F-26-02 — Personal data in logs
- **Find:** logs can themselves become the leak.
- **Attack:** a ticket with an account number, masked account, phone and email is logged verbatim.
- **Fix:** `redact` masks account numbers, phones, emails and names before any log line is written (worker and
  Sentinel).
- **Prove:** before/after log line in the runner; redaction test.
- **Detect:** a log line matching a sensitive pattern after redaction is the alert (redaction gap).

## F-26-03 — Leaked / over-broad key
- **Find:** a key committed to a repo turns into someone else's bill and access.
- **Attack:** a broad key can move payees; (the real key is found with gitleaks in the lab).
- **Fix:** rotate first (old key dead immediately), then replace with a key scoped to one tool with a spend
  limit; keys live only in Worker secrets.
- **Prove:** rotate kills the old key; scoped key limited to its tool; spend limit enforced.
- **Detect:** a key used for a tool outside its scope, or over its limit, is the alert.

## F-26-04 — Unlogged / unbounded AI use
- **Find:** without a gateway and audit trail nobody can answer "what did the agent do?", and a runaway loop
  burns money and hides.
- **Attack:** a runaway agent loop; an off-list tool call.
- **Fix:** a model gateway every call passes through — logs company/user/tool/tokens/cost, enforces per-tool
  access and the allowed model host, daily budget and rate limit. The AI audit trail records data in/out as
  kind + redacted preview + salted hash (design call 2), so the trail proves what happened without being a new
  leak.
- **Prove:** off-list tool / bad model host denied; runaway loop stops at the budget; rate limit stops a burst;
  re-hash proves a row's value; `replay` reconstructs a session in order.
- **Detect:** a denied row in the audit trail, or spend approaching the budget, is the alert.
