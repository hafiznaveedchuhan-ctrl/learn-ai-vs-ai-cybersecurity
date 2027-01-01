#!/usr/bin/env bash
# Step 14 testing target: deleting a log on a server raises an alert (as an attacker covering tracks would).
set -uo pipefail
source "$(dirname "$0")/wazuh-lib.sh"
S=clab-valmora-files
# Yesterday's auth log: rotation leaves auth.log.1; make one with a synthetic line if this lab is new.
docker exec "$S" sh -c 'test -f /var/log/auth.log.1 || echo "Jan  1 00:00:01 files sshd[1]: synthetic line for step 14" > /var/log/auth.log.1'
sleep 15   # let FIM record the file before it goes
start=$(date -u +%Y-%m-%dT%H:%M:%SZ); t0=$SECONDS
docker exec "$S" rm -f /var/log/auth.log.1
echo "Deleted /var/log/auth.log.1 on files at $start."
f=$(wait_for 300 findings_since "$start" "Log file deleted") || { echo "FAIL: no alert within 5 minutes of deleting a log"; exit 1; }
echo "PASS: alert after $((SECONDS-t0)) s: $(echo "$f" | head -1)"
c=$(findings_since "$start" "Logs cleared") && [ -n "$c" ] && echo "  auditd rule fired too: $(echo "$c" | head -1)" || echo "  (auditd rule did not fire; FIM caught it)"
