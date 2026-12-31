# Step 12 notes: A Worker That Wakes

Live: ___
Lab: none (Cloudflare Worker, Queues, Durable Objects, Neon) · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | Which model runs Sentinel, and what it may do without a person (design call) | 1: Claude Haiku; it reads, explains and files a case alone. 2: Claude Sonnet, the same work; better judgement at about 3 to 4 times the model cost. 3: a free or local model (Workers AI); almost no model cost, but more weak answers go to a person, at about $0.80 per 4-minute check | Me | 1. Most of the work is already planned, and the model only carries it out, so Haiku is enough. Sentinel may read, explain and file a case alone; anything it is unsure of goes to a person, and nothing changes a system. | ___ |

## What I did and how to repeat it

- **Ingest needs a company's key (`sentinel/src/ingest/keys.ts`):** every sender posts with `Authorization: Bearer sik_...`. The key belongs to one company (table `ingest_key` in D1 `sentinel-auth`, `sentinel/migrations/d1-auth/0002_ingest_keys.sql`, only a SHA-256 is stored). The company comes from the key, never from the alert's `org` field: no key gives 401, an alert that names another company gives 403 and is filed under neither. Make a key with `node sentinel/scripts/new-ingest-key.ts <company> "<label>"` in your own terminal; it prints the key once.
- **The alert queue (`sentinel/cloudflare.config.ts`):** queue `sentinel-alerts`, consumer with `maxRetries: 3`, then the dead-letter queue `sentinel-alerts-dlq`; batches of up to 100. `/ingest` sends each accepted alert with the tenant envelope `{ orgId, requestId, alertKey, receivedAt, alert }` (`sentinel/src/queue/message.ts`) and answers 202.
- **Idempotency key:** SHA-256 of the company and the alert exactly as the box wrote it, time seen included, without the sender's line number. The same alert delivered twice, or sent again under a new number, has the same key; two different alerts in the same second do not.
- **The consumer (`sentinel/src/queue/consumer.ts`):** checks the envelope's shape, checks the company again in D1, then files one company's batch in one Neon transaction as Sentinel's worker identity (`sentinel/src/cases/alerts.ts`). A key already in `alerts` changes nothing. A database error retries the batch; a message that can never be valid, or names a company that no longer exists, is logged and dropped.
- **Neon (`sentinel/migrations/neon/0003_alerts.sql`):** new table `alerts` (one row per alert, primary key `(org_id, alert_key)`), row-level security enabled and forced like the other six tables; cases can now be `grouped`, and carry the sweep's pattern and the investigation's summary and severity. Case numbers are picked under a per-company lock, so two filings never get the same number.
- **Sentinel's worker identity (`sentinel/src/auth/roles.ts`):** role `sentinel` may read cases, file a case and write a summary, nothing else. It is not one of the people roles, so no person can be given it. Every write it makes is in the audit log as `sentinel:worker`.
- **WatchDesk (`sentinel/src/watch/desk.ts`):** one Durable Object per company, named `org:<orgId>` from the verified company. It holds the open cases, the company's limit on investigations running at once (default 2) and who is on call. It also refuses, inside the object, any call for another company than the one it was made for. Why one object per company: one instance per name, with its own consistent storage, so "is there room for one more investigation?" is answered in one place, and one company's flood never uses another company's limit.
- **Investigations on Pi Durable (`sentinel/src/watch/desk.ts`, `sentinel/src/watch/tools.ts`):** for each new case the desk starts one Pi Durable conversation, stored in the desk's own SQLite. The model calls Sentinel's own MCP tools (`get_case`, `lookup_asset`, `explain_alert`) through a real MCP client connected in memory to the same server people use, as the worker, then `file_summary` writes a plain-words summary and a severity on the case and ends the run. The model is one line in `sentinel/src/watch/model.ts` (Claude Haiku 5.5, from my design call). Without `ANTHROPIC_API_KEY` the cases are filed and wait; nothing is sent anywhere.
- **A killed run resumes:** every step is committed before the next. The test kills the desk (`ctx.abort()`) while the model is answering the second turn; the alarm starts a new instance, which opens the harness from storage and finishes the run. `get_case` ran once (before the kill) and only `file_summary` ran after it.
- **The 15-minute sweep (`sentinel/src/sweep.ts`, cron `*/15 * * * *`):** per company, as the worker, alerts received in the last 75 minutes (an hour plus one interval) from the same address, then against the same asset, seen in the same hour, at least 5 on at least 2 cases, become one pattern case; the other cases are marked grouped into it and the pattern is noted in plain words. A later alert joins the open pattern case. A second sweep groups nothing twice.
- **Replay and flood (`evidence/replay.txt`, `evidence/sweep-patterns.txt`):** 550 lines: 540 accepted, 10 refused with a reason; 499 alerts filed (450 Valmora, 49 Northwind Test), 41 repeated lines filed once. The sweep found I1 (150 scan alerts from 203.0.113.66), I2 (41 mail logins from 198.51.100.77), I5 (25 long DNS labels from 10.66.20.28) and Northwind's own scan (20 alerts), and grouped the router's routine update noise by hour. The second replay filed nothing. 5,000 duplicates in 50 batches: all acknowledged, nothing filed, nothing retried, about 15,000 queue operations (about $0.006), no model calls.
- **Tests:** `npm test` in `sentinel/`: architecture check, then 197 tests in 13 files (`evidence/test-run.txt`), with Postgres for Neon from `scripts/test-db.sh`. Step 12's own: `tests/worker/queue.test.ts`, `desk.test.ts`, `sweep.test.ts`, `replay.test.ts`. The cross-tenant suite now also checks `alerts`.
- **Replay into a live Sentinel:** `SENTINEL_URL=... SENTINEL_KEY_VALMORA=... SENTINEL_KEY_NORTHWIND=... node sentinel/scripts/replay-day.ts`.

## To make it live (in your own terminal)

1. In the Neon SQL Editor, as the owner: run `sentinel/migrations/neon/0003_alerts.sql` after 0001 and 0002.
2. Apply `sentinel/migrations/d1-auth/0002_ingest_keys.sql` to the `sentinel-auth` D1 database with `npx cf d1 migrations apply` (see its `--help`); it adds `ingest_key`.
3. `npx cf queues create sentinel-alerts` and `npx cf queues create sentinel-alerts-dlq`.
4. `npx cf workers secrets update ANTHROPIC_API_KEY` (and `BETTER_AUTH_SECRET` if not set), then `npx cf deploy`.
5. Make one ingest key per company with `scripts/new-ingest-key.ts`, keep them in `lab/secrets/`, then replay the day with `scripts/replay-day.ts`.

## Explanations, drill score and model cost

Three explanations from the live run: ___
Drill score against `recorded-day-key.md` (right / partly right / wrong per incident): ___
Model cost of the run: ___
