#!/usr/bin/env bash
# Scan the repo and a container image for secrets and known-vulnerable dependencies. Writes reports to
# step-21-email-cloud-and-supply-chain/evidence/. Run from the repo root. Lab / CI only.
set -uo pipefail
out="step-21-email-cloud-and-supply-chain/evidence"; mkdir -p "$out"
cfg="lab/configs/supply-chain/.gitleaks.toml"

echo "== gitleaks (secrets in history) =="
gitleaks detect --redact --config "$cfg" --report-format json --report-path "$out/gitleaks.json" || echo "gitleaks found secrets (see report)"

echo "== OSV-Scanner (dependencies) =="
osv-scanner --format json --output "$out/osv.json" -r . || echo "osv-scanner found vulnerabilities (see report)"

echo "== Trivy (filesystem + image) =="
trivy fs --quiet --format json --output "$out/trivy-fs.json" . || true
# Example image scan (set IMAGE to a lab image built by lab/up.sh):
# trivy image --quiet --format json --output "$out/trivy-image.json" "$IMAGE" || true

echo "reports in $out/"
