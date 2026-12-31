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
