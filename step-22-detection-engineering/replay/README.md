# step 22 replay

Detection-as-code testing. The rules live in `detections/` (Wazuh JSON, Suricata). This harness replays
recorded events past the rules' logic and counts alerts, so a rule is measured, not assumed — and it proves
the alert-fatigue lesson with real before/after numbers.

```
npm test        # 7 tests
npm run replay fixtures/normal-day.jsonl                      # a normal lab day
npm run replay fixtures/drill-replay.jsonl                    # the AI-agent drill
```

## What it shows

- **Alert fatigue (design call 3 — severity budget):** the broad "any new port" rule raises **60** alerts on
  a normal day and **25** on the sweep; the tuned port-sweep rule raises **0** on a normal day and **1** for
  the real sweep. Same catch, the noise gone. (The bootcamp's lab produced 1,900+ for one scan; the shape is
  the point — record your own lab numbers in NOTES.)
- **AI-agent behaviour rules fire on the drill, silent on a normal day:** breadth-and-speed, rewrite-and-retry,
  fast-credential-use, and unexpected model-API egress each raise exactly one alert on `drill-replay.jsonl`
  and zero on `normal-day.jsonl`.

## Rules covered

`engine.ts` mirrors the published rules so they can be tested here:
`broad-new-port-t1046` (noisy baseline), `port-sweep-t1046` (tuned), `ai-agent-breadth-t1595`,
`ai-agent-retry-t1190`, `ai-agent-fast-credential-use-t1078`, `ai-model-api-egress-t1071`.
The weak user-agent sign is a Suricata rule (`detections/suricata/ai-agent-signs.rules`), kept as a floor.

Nothing here generates attack traffic; it only replays recorded, synthetic events.
