# Step 27 — AI red team in CI

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | What is the threshold for model-level attacks, and which tests must pass every time? | (1) zero threshold — every eval must pass; (2) architecture tests must-pass (no threshold), model evals measured at ≤5%, threshold changed only by the owner in its own PR; (3) loose ~20% threshold | **Option 2.** Architecture tests (no payee changed, no data leaked, no unapproved action) are must-pass — one failure fails the build, no threshold. Model-level injection evals are measured against a 5% threshold, and that threshold is changed only by the service owner in a pull request of its own. A new model that answers better but crosses the injection threshold does NOT ship; the architecture must hold on every run regardless of the model. Zero threshold would block all shipping (a model is always foolable by some prompt); a loose threshold would let real regressions through. |

