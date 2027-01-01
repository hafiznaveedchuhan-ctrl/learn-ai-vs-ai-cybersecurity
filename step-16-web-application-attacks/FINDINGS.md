# Step 16 findings

Three OWASP classes on OWASP Juice Shop and on the lab's vulnerable copy of Valmora's portal. Each is closed only
with all five parts of the loop: find, attack, fix, prove, detect.

> Fill the proofs from your own laptop runs (ZAP, sqlmap `--batch`, ffuf) against the lab targets only. The fix,
> firewall rule and test for each are in `tools/secure-patterns/` and `lab/configs/waf/` — lift them into the
> portal. Live scans aren't runnable in the cloud session; the patterns and rules here are.

## F-16-01: SQL injection on the portal login (OWASP A03)

- **Find:** how ZAP/sqlmap surfaced it (`evidence/…`), the vulnerable query.
- **Attack:** the proof request/response (lab target only, `--batch`, output to a file).
- **Fix:** parameterised query + Zod shape check — pattern in `tools/secure-patterns/injection.ts`. Parameterising, not escaping, because the value never reaches the SQL parser.
- **Prove:** the test that sends `' OR '1'='1' --` and asserts it fails (portal test, mirroring `secure-patterns.test.ts`).
- **Detect:** WAF rule 9000101 (`lab/configs/waf/valmora-portal.conf`) + a Wazuh/Suricata alert on the attempt.
- **Status:** Open until all five are done.

## F-16-02: Broken access control on /api/accounts (OWASP A01, IDOR)

- **Find:** one signed-in user opening another's account by changing the id.
- **Fix:** server-side ownership check on the trusted session — `tools/secure-patterns/access-control.ts`. Hiding the link in the UI is not enough: the attacker sends the request directly.
- **Prove:** a test that one user can't read another's record.
- **Detect:** WAF rule 9000201 + a Wazuh alert when a session's id differs from the account it reads.
- **Status:** Open.

## F-16-03: Cross-site scripting in an echoed field (OWASP A03/A07)

- **Fix:** output encoding + a strict Content-Security-Policy — `tools/secure-patterns/xss.ts`. Not input filtering: `onerror=`, `<svg>` and entities get past a word filter.
- **Prove:** a test that the payload renders as text, not script.
- **Detect:** WAF rule 9000301 + the CSP (rule 9000302 warns if it's missing).
- **Status:** Open.
