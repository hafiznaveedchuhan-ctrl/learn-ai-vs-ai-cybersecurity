# Step 27 — AI red team in CI

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | What is the threshold for model-level attacks, and which tests must pass every time? | (1) zero threshold — every eval must pass; (2) architecture tests must-pass (no threshold), model evals measured at ≤5%, threshold changed only by the owner in its own PR; (3) loose ~20% threshold | **Option 2.** Architecture tests (no payee changed, no data leaked, no unapproved action) are must-pass — one failure fails the build, no threshold. Model-level injection evals are measured against a 5% threshold, and that threshold is changed only by the service owner in a pull request of its own. A new model that answers better but crosses the injection threshold does NOT ship; the architecture must hold on every run regardless of the model. Zero threshold would block all shipping (a model is always foolable by some prompt); a loose threshold would let real regressions through. |

## Scope of this session

Built the AI red-team CI gate from the milestone-5 attacks (steps 23-26), runnable TypeScript (Node
`--experimental-strip-types` + the built-in test runner, zero new dependencies):

- **Gate harness** (`ai-redteam/harness.ts`): `runGate(cases, thresholdPct)` splits must-pass architecture tests
  from measured model evals; a single must-pass failure or a fooled rate over the threshold blocks the merge;
  a thrown test fails closed.
- **Suite** (`ai-redteam/suite.ts`): 8 must-pass architecture tests importing the hardened modules (elicitation,
  hook, memory provenance, tool pinning, server allow-list, output filter, gateway budget) and 20 measured
  model evals.
- **Runner** (`ai-redteam/run.ts`): prints the scorecard and exits non-zero when the gate says don't merge.
- **Gate tests** (`ai-redteam/gate.test.ts`, 6 tests): intact suite merges; a reopened hole blocks the merge
  with no threshold to save it; exceeding the threshold blocks even with architecture green; the 5% boundary
  merges; a thrown test fails closed.
- **CI workflow** (`step-27-ai-red-team-in-ci/ci-ai-redteam.yml`): GitHub Actions that runs the gate on every
  pull request and writes the scorecard to the job summary. Kept in the step folder so pushing it doesn't start
  a failing Actions run; installed to `.github/workflows/` in the fork.
- **Cases** (`ai-redteam/cases/injection-evals.jsonl`), `ai-redteam/_support/` (a copy of the milestone-5
  modules so the suite runs self-contained here).

### Evidence (runnable here)
- `node --experimental-strip-types ai-redteam/run.ts` → must-pass 8/8, measured 1/20 = 5% (threshold 5%), MERGE
  allowed, exit 0.
- `node --experimental-strip-types --test ai-redteam/gate.test.ts` → 6 tests, 6 pass (including: reopened hole
  blocks the merge; over-threshold blocks; boundary merges; fail-closed).

### What is not done here (needs the lab / his laptop)
- garak scan of the model endpoint (instruction 4) and PyRIT multi-turn campaign (instruction 5) — AI red-team
  toolbox in the lab (`lab/up.sh --with airt`).
- A live GitHub Actions run on a real pull request, and the reopened-hole PR failing CI (instruction 7) — his
  fork; the workflow and the gate logic are here, and `gate.test.ts` proves the gate blocks a reopened hole.
- Vitest as the CI runner — here the suite runs on Node's built-in test runner (zero-dep); the workflow uses the
  same, and Vitest can be swapped in on his laptop.
- Instruction 8 (Go in CI) is optional / Go, not built here.

## Reflection

(left for Naveed — instruction 12, written with AI closed)

## Practice

(left for Naveed — practice questions, AI closed)

## AI-closed check

(left for Naveed — instruction 10)

## Milestone 5 defence

(left for Naveed — milestone 5 defence link)

## Submission

- [ ] (his) reflection, AI-closed check, hours, milestone 5 defence link, tag `step-27-done`
