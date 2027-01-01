# Step 22 findings — detection engineering

Detection-as-code: rules in `detections/`, tested by replaying recorded (synthetic) attacks. Each finding
ends in the loop: **find**, **attack** (lab replay), **fix**, **prove** (test fails before / passes after),
**detect** (the rule itself). Live Sentinel-vs-rules benchmark numbers come from the lab (laptop); this file
records the rules built here and what the replay proves.

## F-22-01 — alert fatigue: a broad rule buries the real one

- **Find:** a broad "any connection to a new port" rule fires on every new connection — on a normal day it
  floods the team (the bootcamp's lab saw 1,900+ for one scan).
- **Attack (replay):** a port sweep (one source, 25 new ports across 4 hosts in 60s) hidden in a normal day.
- **Fix:** tune to `port-sweep-t1046` — fire once when a source opens many new ports across several hosts in
  a minute; stay quiet on ordinary new connections.
- **Prove:** `replay.test.ts` — broad raises 60 (normal) / 25 (sweep); tuned raises 0 (normal) / 1 (sweep).
  Same catch, noise gone.
- **Detect:** `detections/wazuh/port-sweep-t1046.json` (supersedes `broad-new-port-t1046.json`).
- **Status:** fixed. Design call 3: the broad rule is low-severity and over budget → tuned, not exempt.

## F-22-02 — an AI attack agent moves too broad and too fast for a human

- **Find:** an autonomous agent hits many hosts with many techniques in minutes — a pattern, not a tool.
- **Attack (replay):** `drill-replay.jsonl` — one source, 4 techniques across 6 hosts in 5 minutes.
- **Fix/Detect:** `ai-agent-breadth-t1595.json` keys on breadth+speed, so changing the tool doesn't evade it.
- **Prove:** fires once on the drill, zero on a normal day.
- **Status:** detected. Critical → budget-exempt (priority lane), never suppressed by volume.

## F-22-03 — the agent rewrites a blocked request and retries at machine speed

- **Find:** a failed request is rewritten and retried within seconds, over and over.
- **Attack (replay):** 5 fail→changed-retry pairs to /login within 30s windows.
- **Fix/Detect:** `ai-agent-retry-t1190.json` (>=4 fail→changed-retry from one source in 30s).
- **Prove:** fires once on the drill, zero on a normal day.
- **Status:** detected. High → priority lane.

## F-22-04 — a stolen credential is used almost the moment it is taken

- **Find:** a credential is exposed (leak/dump) and used for a successful sign-in minutes later.
- **Attack (replay):** credential exposed at 10:03, used from the foothold at 10:05:30 (150s later).
- **Fix/Detect:** `ai-agent-fast-credential-use-t1078.json` (exposed → auth-success, same id, within 10m).
- **Prove:** fires once on the drill, zero on a normal day.
- **Status:** detected. Critical → budget-exempt.

## F-22-05 — an agent on a foothold calls an AI model API (the FBI's key sign)

- **Find:** the attacker's agents call an outside model provider from inside the network; only Sentinel's
  bridge and the support worker should ever do that.
- **Attack (replay):** `kiosk-7` (10.66.20.99) calls api.anthropic.com.
- **Fix/Detect:** `ai-model-api-egress-t1071.json` — allowlist Sentinel bridge + support worker, alert on any
  other source to a model host. `tests/ai-agent-console-check.sh` also confirms no agent console on 8000/8080.
- **Prove:** fires once on the drill (the foothold), zero on a normal day (bridge/worker allowed).
- **Status:** detected. Critical → budget-exempt. The weak UA sign
  (`detections/suricata/ai-agent-signs.rules`) supplements it and is easy to dodge.

## F-22-06 — is the AI defender worth it? (benchmark)

- **Find:** the thesis "only AI can defend against AI" must be measured, not assumed.
- **Attack (replay):** milestone-3 attacks + a normal day, past rules-alone and past Sentinel.
- **Prove:** the benchmark table (detection rate, false alarms, median time to a case, model cost) — run on
  the lab with Sentinel live (laptop). Report honestly where rules win and where Sentinel wins.
- **Status:** methodology + scorecard template in NOTES; live numbers pending the lab run.
