# Step 10 notes: Sentinel's MCP Server

Live: https://sentinel-step-10.hnaveed264.workers.dev/mcp
Lab: none (Cloudflare Worker) · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___
Clients: Claude and ChatGPT

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | How much `explain_alert` should say, and what it must never return (design call) | 1: the whole alert, raw log included. 2: a short summary only (alert id, time, source, severity, alert name, asset name, one line on what it is and how worried to be, and the next step), never the raw log, secrets, another company's data, or people's names or emails. 3: the summary plus a 300-character excerpt of the raw log, with secrets and personal data masked | Me | 2. The detail lives in the logs and events, and that is where we look closely to work out an alert; the chat only needs the short summary. | If analysts keep asking for the log line behind an answer, I'll add a short masked excerpt (option 3). |

## What I did and how to repeat it

- MCP server at `/mcp` in `sentinel/src/index.ts`: `createMcpHandler` from `agents/mcp/server` (agents 0.39.0) with MCP SDK v2 (`@modelcontextprotocol/server` 2.6.0), created once at module level. Each request gets a fresh server from the factory, built for the company that the verified key names. No `McpAgent`.
- Sign-in gate for now (`sentinel/src/mcp/auth.ts`): a bootcamp test key `stk1.<company>.<expires>.<signature>`, signed with HMAC-SHA256 by the Worker secret `MCP_TEST_KEY_SECRET`. No key, a wrong key, a key changed to another company and an expired key all get the same 401 with no data. The company comes only from the verified key; no tool takes a company or a user. Step 11 replaces this gate with real sign-in.
- Three read-only tools (`sentinel/src/mcp/server.ts`), each with a Zod 4 input and output schema in `z.object`, a description written for the model, `readOnlyHint: true`, `destructiveHint: false`, and a structured result with a one-line text summary:
  - `list_alerts`: newest first, at most 20 a page, an optional minimum severity, a cursor for the next page.
  - `lookup_asset`: by hostname or address, from a synthetic asset list (`sentinel/src/mcp/assets.ts`), owners are teams.
  - `explain_alert`: the fields of my design call only: alert id, time, source, severity, name, asset, what it is, how worried to be, next step. Usernames, emails and secrets are taken out of the name (`redact` in `sentinel/src/mcp/alerts.ts`).
- Alerts: step 9's recorded day (`test/samples/recorded-day.jsonl`), parsed by step 9's schemas: 490 Valmora alerts and 50 Northwind Test alerts. Each company sees only its own.
- Tests (`npm test`, Workers runtime): 83 pass (`evidence/test-run.txt`). `test/no-auth.test.ts` (35 tests): `tools/list` and every tool with no key, an empty key, a wrong key, a key signed with another secret, a key changed to another company, an expired key, random text and Basic instead of Bearer: 401 every time, the same body, and no alert, host, address or tool name in the answer. `test/mcp-tools.test.ts` (14 tests): limits, paging, severity filter, company isolation, no usernames, asset lookup, explain_alert's fields, and the same answer for an unknown id and another company's id.
- MCP Inspector (CLI, against the Worker running locally): `tools/list` shows the three tools and their schemas; each tool called with the test key (`evidence/inspector-*.json`). Without a key, Inspector got 401 and asked for sign-in (`evidence/inspector-no-key.txt`). Inspector's `--strict` check: 0 errors, 0 warnings after `nextCursor` became optional instead of nullable.
- Deployed 2026-12-31 as `sentinel-step-10` with the secret given at deploy (`cf deploy --secrets-file`), so it is never in a file in the repo. Live check: `/mcp` without a key answers `{"error":"unauthorized"}`.
- How to repeat: in `sentinel/`, `npm install`, `npm run typecheck`, `npm test`. Make a key in your own terminal: `MCP_TEST_KEY_SECRET=<the Worker's secret> node scripts/make-test-key.ts valmora 72`.

## Trick questions

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
