#!/usr/bin/env bash
# Pre-commit hook: block a commit that contains a secret. Install as .git/hooks/pre-commit (chmod +x), or
# wire it through the `pre-commit` framework. Uses the repo's .gitleaks.toml.
set -euo pipefail
cfg="$(git rev-parse --show-toplevel)/lab/configs/supply-chain/.gitleaks.toml"
echo "gitleaks: scanning staged changes..."
if ! gitleaks protect --staged --redact --config "$cfg"; then
  echo
  echo "COMMIT BLOCKED: a secret was found in the staged changes."
  echo "Remove it, move the value to lab/secrets/ or .dev.vars (git-ignored), and commit again."
  echo "If the secret was ever committed before, treat it as leaked and ROTATE it."
  exit 1
fi
echo "gitleaks: clean."
