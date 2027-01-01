#!/usr/bin/env bash
# Step 14 testing target: a scan from Kali becomes a Wazuh finding and then a Sentinel case within five minutes.
# Needs: lab/up.sh --servers --soc --with ids, lab/soc/connect.sh, lab/soc/rules.sh and lab/bridge/run.sh.
set -uo pipefail
source "$(dirname "$0")/wazuh-lib.sh"
start=$(date -u +%Y-%m-%dT%H:%M:%SZ); t0=$SECONDS
docker exec clab-valmora-kali nmap -sS -T4 --top-ports 100 10.66.10.0/24 -oX /tmp/step14-scan.xml >/dev/null 2>&1 \
  || { echo "FAIL: the scan from Kali did not run"; exit 1; }
echo "Scan from Kali done at $start."
f=$(wait_for 300 findings_since "$start" "reconnaissance") || { echo "FAIL: no reconnaissance finding within 5 minutes"; exit 1; }
id=$(echo "$f" | head -1 | awk '{print $2}')
echo "Finding after $((SECONDS-t0)) s: $(echo "$f" | head -1)"
delivered() { grep -o "\"$id\"" "$LAB/secrets/bridge-state/state.json"; }   # the bridge's list of findings Sentinel accepted
wait_for $((300-(SECONDS-t0))) delivered >/dev/null \
  || { echo "FAIL: the bridge did not deliver finding $id to Sentinel within 5 minutes of the scan"; exit 1; }
echo "Sentinel accepted it after $((SECONDS-t0)) s (bridge log: $(docker logs valmora-bridge 2>&1 | grep 'sent to Sentinel' | tail -1))."
[ $((SECONDS-t0)) -le 300 ] && echo "PASS: scan to Sentinel case in $((SECONDS-t0)) s" || { echo "FAIL: took $((SECONDS-t0)) s"; exit 1; }
