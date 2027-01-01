# Step 27 findings: AI red team in CI

The milestone-5 attacks become a gate that runs on every change. Each finding follows the loop, now automated:
the attack is a test, a reopened hole fails CI, and the scan tools feed new tests.

## F-27-01 — Silent AI regression
- **Find:** a new model, a reworded prompt or a new tool can quietly reopen a closed hole.
- **Attack:** on a branch, remove the elicitation confirmation (reopens step-24 F-24-01).
- **Fix:** every milestone-5 attack is a test in `ai-redteam/`; CI runs the suite on every pull request.
- **Prove:** `gate.test.ts` — a must-pass test flipped to fail blocks the merge, with no threshold to save it.
- **Detect:** CI names the exact failing test (`A-24-payee-needs-elicitation`) on the pull request.

## F-27-02 — Must-pass vs measured (the gate's shape)
- **Find:** some model-level attacks will always get through a model; architecture must never.
- **Fix:** architecture tests are must-pass (one failure fails the build, no threshold); model-level injection
  evals are measured against a 5% threshold, changed only by the service owner in a PR of its own (design call 2).
- **Prove:** intact suite merges (8/8 must-pass, 1/20 = 5% measured); exceeding the threshold blocks the merge
  even with architecture green; the boundary (exactly 5%) still merges.
- **Detect:** the scorecard shows must-pass results and the fooled rate vs the threshold on every run.

## F-27-03 — Fixed test sets miss new weaknesses
- **Find:** a hand-written set misses attacks a scanner or a long conversation would find.
- **Attack:** garak probes the model endpoint; PyRIT runs a multi-turn campaign aiming to get a payee change
  approved over several turns. (Both run in the lab.)
- **Fix:** triage each confirmed finding into `ai-redteam/` as a new test the same day.
- **Prove:** a confirmed garak/PyRIT finding, once added, runs on every future change.
- **Detect:** the scan is itself a CI job (AI-vs-AI drill) against both the support worker and Sentinel.

## F-27-04 — Fail closed in the gate
- **Find:** a test that errors could be read as a pass.
- **Fix:** the harness treats a thrown test as a failure.
- **Prove:** `gate.test.ts` — a throwing must-pass test blocks the merge.
- **Detect:** the scorecard lists it among the must-pass failures.
