# secure-patterns: the correct fix for each OWASP class (step 16)

Each module has the broken pattern (what the portal does now) and the fix, with a test that fails on the broken
one and passes on the fix. Lift the pattern into Valmora's portal; these run on their own so you can see the
difference first. `npm test` (node's own runner, no network, no dependency).

- **`injection.ts` (A03):** parameterised query + Zod shape check. The value never reaches the SQL parser, so
  `' OR '1'='1' --` can't change the query. Escaping is not the fix — it always misses a case.
- **`access-control.ts` (A01):** a server-side ownership check on the trusted session. A customer reads only
  their own account; the broken version returns any account by id (IDOR). Hiding the link in the UI is not a fix.
- **`xss.ts` (A03/A07):** output encoding + a strict Content-Security-Policy. User text renders as text, and no
  inline script runs. Filtering the word "script" is not the fix — `onerror=`, `<svg>` and entities sail past.

`zod-lite.ts` is a tiny stand-in so these run with no dependency; in the portal use the real `zod`.
