#!/usr/bin/env bash
# Step 22: check that no unauthenticated AI-agent operator console is reachable in Valmora HQ.
# ARTEX/Cairn/Strix ship an operator console on 8000 or 8080 (GitGuardian fingerprints; FBI FLASH).
# Run from Kali inside the lab. PASS = nothing answers on those ports across HQ. Lab only.
set -uo pipefail
PORTS="8000 8080"
# HQ hosts to probe (lab addresses). Adjust to your SCOPE.md host list.
HOSTS="${HQ_HOSTS:-10.66.10.20 10.66.10.25 10.66.10.30 10.66.20.10 10.66.20.99}"
fail=0
for h in $HOSTS; do
  for p in $PORTS; do
    # -m timeout, --fail so only a real HTTP answer counts; no redirects followed.
    if curl -s -m 3 --fail --noproxy "$h" "http://$h:$p/" -o /dev/null 2>/dev/null; then
      echo "FAIL: something answers on $h:$p (possible agent console)"
      fail=1
    fi
  done
done
if [ "$fail" -eq 0 ]; then echo "PASS: no AI-agent console reachable on ${PORTS// /, } across HQ"; fi
exit $fail
