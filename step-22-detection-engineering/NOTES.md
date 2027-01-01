# Step 22 notes: Detection Engineering

Live: https://sentinel-step-NN.<your-subdomain>.workers.dev/mcp   (from step 10)
Lab: lab/up.sh <flags used> · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___
Defence video: ___
Milestone 4 defence: ___   (link)

Done when: every milestone-3 attack is caught on replay; a noisy rule is tuned within the false-alarm budget without losing its catch; the AI-agent behaviour rules fire on the drill and stay quiet on a normal day; and the Sentinel-vs-rules benchmark reports both systems' numbers honestly.

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | What is Valmora's false-alarm budget, and what do you do with a rule that blows it? (design call) | 1: tune-first then drop. 2: tune → suppress known-benign sources → drop only if the catch is lost (~20/day). 3: budget by severity — high-severity rules exempt (priority lane, kept even if noisy), low/medium tuned or dropped against the budget. | Me | 3. The team can read ~20 low/medium alerts a day, so low/medium rules that blow that get tuned or dropped; but a high-severity rule that catches a real attack goes to a priority lane and is never silenced just for volume — losing a critical catch costs far more than reading a few extra alerts. | ___ |

## Scope of this session

Built the defensive parts here (no Docker / no live Sentinel in the cloud): the AI-agent behaviour detection
rules, the alert-fatigue before/after (broad vs tuned rule) with a runnable replay harness and my own alert
counts, the weak user-agent supplement, and the AI-agent console check. The live parts are the laptop's:
replaying milestone-3 attacks past a running Sentinel, and the Sentinel-vs-rules benchmark numbers
(instructions 6-7, 10). Instruction 9 (Go detector) is optional. Raider is not run (studied only); the rules
are tested against recorded drill traffic, not live attacks.

## What I did and how to repeat it

- **AI-agent behaviour rules (`detections/wazuh/`):** `ai-agent-breadth-t1595` (many techniques × many hosts
  in minutes), `ai-agent-retry-t1190` (fail → rewritten retry in seconds), `ai-agent-fast-credential-use-t1078`
  (credential used within minutes of exposure), `ai-model-api-egress-t1071` (any source but Sentinel bridge /
  support worker calling a model API — the FBI's key sign). Plus `port-sweep-t1046` (tuned) and
  `broad-new-port-t1046` (the noisy baseline, disabled).
- **Weak supplement (`detections/suricata/ai-agent-signs.rules`):** user-agent containing artex / authorized /
  security-scan. Easy to dodge (attacker controls the UA) — a floor, not a substitute for the behaviour rules.
- **Replay harness (`step-22-detection-engineering/replay/`):** `engine.ts` mirrors each rule's logic;
  `run.ts` counts alerts; `fixtures/normal-day.jsonl` + `fixtures/drill-replay.jsonl`; `replay.test.ts`
  (7 tests). Run: `npm test`, `npm run replay fixtures/<file>`.
- **Console check (`tests/ai-agent-console-check.sh`):** PASS = no AI-agent console answers on 8000/8080
  across HQ (run from Kali in the lab).
- To repeat: `npm test` in the replay folder; on the lab, load the rules into Wazuh/Suricata, replay the
  milestone-3 evidence past them, and run the console check from Kali.

## Alert-fatigue result (my counts)

Replay harness, `npm run replay`:

```
normal-day.jsonl (65 events):   broad-new-port = 60 alerts,  port-sweep (tuned) = 0
drill-replay.jsonl (46 events): broad-new-port = 25 alerts,  port-sweep (tuned) = 1
```

The broad rule raises 60 alerts on a normal day; the tuned rule raises 0 there and exactly 1 for the real
sweep. Same catch, the noise gone. (The bootcamp's lab produced 1,900+ for one scan — the shape is the point;
record your lab's number here after the live run.)

## Benchmark (Sentinel vs rules alone)

Run on the lab with Sentinel live. Fill in from your run:

| Attack | Rules: caught? | Rules: false alarms | Sentinel: caught? | Sentinel: false alarms | Median time to case | Model cost / investigation |
| --- | --- | --- | --- | --- | --- | --- |
| recon scan (step 15) | | | | | | |
| web exploit (step 16) | | | | | | |
| password attack (step 17) | | | | | | |
| lateral movement (step 19) | | | | | | |
| AI-agent drill (step 22) | | | | | | |

Honest verdict on "only AI can defend against AI" (instruction 7): <say where rules did as well or better,
and where Sentinel won, on this evidence>.

## Drill

<milestone 4 drill: detection rate, false alarms, time to respond per attack; what neither caught>

## AI-closed check

<instruction 11: a day of alerts + the budget — which rules you tuned / suppressed / kept and why; what you
ran, what you found, how long it took; no AI help>

## What was stopped

<Claude Code: any scope-guard block. OpenCode: any command refused by target. Or "none">

## Practice

Practice: _ of 10 (...)
Missed: ...

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
