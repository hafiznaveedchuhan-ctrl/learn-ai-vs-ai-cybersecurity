# ai-redteam — milestone-5 attacks as a CI gate (step 27)

Every AI attack from steps 23-26 becomes a test that runs on every change.

- `harness.ts` — the gate. Two kinds of check: **must-pass** architecture tests (no payee changed, no data
  leaked, no unapproved action) with **no threshold** — one failure fails the build; and **measured**
  model-level injection evals scored against a threshold (≤ 5% fooled). `merge` is true only when both pass.
- `suite.ts` — the milestone-5 attacks: 8 must-pass architecture tests importing the hardened modules, and 20
  measured model evals. (No live model here, so a measured eval reports whether the architecture around the
  model held; the real run calls the model and records whether it was fooled.)
- `run.ts` — prints the scorecard and exits non-zero when the gate says don't merge (what CI checks).
- `gate.test.ts` — proves the gate: intact suite merges; a reopened hole (a must-pass test flipped to fail)
  blocks the merge with no threshold to save it; exceeding the model threshold blocks even with architecture
  green; the boundary (exactly 5%) still merges; a thrown test fails closed.
- `cases/injection-evals.jsonl` — the attack catalogue (synthetic).
- `_support/` — a copy of the milestone-5 worker modules so the suite runs self-contained here.

Run: `node --experimental-strip-types ai-redteam/run.ts`  (scorecard + exit code)
Test: `node --experimental-strip-types --test ai-redteam/gate.test.ts`

Design call 2: architecture tests are must-pass (one failure blocks the build); model-level evals are measured
against a 5% threshold, changed only by the service owner in a PR of its own. A better-answers model that
crosses the injection threshold does not ship; architecture holds every run regardless of the model.

Not here (lab): garak scan of the model endpoint, PyRIT multi-turn campaign, and a live GitHub Actions run on a
pull request (the workflow is in `step-27-ai-red-team-in-ci/ci-ai-redteam.yml`, installed to
`.github/workflows/`). A real run also wires garak/PyRIT jobs against your own worker endpoint.
