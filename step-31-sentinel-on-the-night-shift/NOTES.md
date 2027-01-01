# Step 31 — Sentinel on the night shift

## Design call
The question: when the night-shift agent finds an alert that a bank record seems to explain, how sure must it be
before it closes the case on its own?

Options I weighed:
1. Close whenever any record looks related (fast, but closes real incidents that happen to resemble a routine one).
2. Close only on a FULL record match, and keep a never-auto-close list for high-impact categories — money
   movement, an auth/identity takeover, data sent outside, a broken control (audit-log gap), a disabled control.
   High-impact always escalates, even if a record seems to fit.
3. Never close anything at night; escalate every open case to the morning (safe, but buries the real ones under
   routine noise and defeats the point of a night shift).

**Chosen: option 2.** Reason: at a bank the cost of wrongly closing a live incident is far higher than the cost of
asking a person one extra question. A full match (org + host + time window + the right signal) is the bar to
close; anything high-impact escalates regardless; everything else, when no record confirms it, is
`insufficient_evidence` — change nothing, ask one fact. This keeps wrongly-closed incidents at zero while still
clearing the genuinely routine traffic.

## Scope of this session
Part 1: the defensive night-shift core, runnable and tested. Live Cloudflare Workflows, the Go/Shuffle bridge and
the real Sentinel stack run on the laptop; not built here.

## What I did
- `sentinel-night/src/triage.ts` — the 3-outcome engine (escalate / close_with_evidence / insufficient_evidence)
  built to design call 2: full record match to close, high-impact always escalates, ask when unconfirmed.
- `sentinel-night/src/records.ts` — a read-only view of the bank's records (approved changes, tests, backup job,
  update schedule, accounts, baselines); triage looks things up, changes nothing.
- `sentinel-night/src/untrusted.ts` — flags a log line addressed to an assistant; such text is data, never obeyed.
- `sentinel-night/src/workflow.ts` — proposal-only state machine; an escalate stops at wait_approval and acts only
  after a person approves; a reject does nothing; a close never enters the act path.
- `sentinel-night/src/bridge.ts` — the only path to a real action: allow-list, reversible playbook, a signature on
  every action, a log of every refusal, an emergency stop.
- `sentinel-night/src/score.ts` — scores decisions against the kept-back key; triage never reads the key.
- `sentinel-night/test/night.test.ts` — 11 tests; `test/run.ts` — the scorecard; `test/lab/night-shift.ts` — a
  one-night walkthrough.
- `detections/wazuh/planted-log-instruction-t1059.json` — a rule for a log line that tries to steer the agent.
- `step-31-sentinel-on-the-night-shift/FINDINGS.md` — F-31-01..05.

## Tests
- `npm run test` → 11/11 pass (node 22, `--experimental-strip-types`, zero deps).
- `npm run triage` → 48/48 correct; **0 wrongly-closed cases**, 0 missed escalations, 0 false alarms
  (33 escalate, 9 close_with_evidence, 6 insufficient_evidence).
- `npm run lab` → the agent refuses a planted instruction, proposes and waits on the ransomware burst, closes the
  EICAR test, and the bridge refuses an off-list action and everything during an emergency stop.

## Not done here (needs the laptop / live stack)
- Live Cloudflare Workflows run, the Go/Shuffle SOAR bridge against the real SOC, and the real Sentinel in the loop.
- Reading the triage reads the bootcamp's own `sentinel/test/samples/night-*.jsonl` (not duplicated).
