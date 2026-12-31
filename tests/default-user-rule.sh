#!/usr/bin/env bash
# Step 13 (F-13-01, detect): the rule detections/default-user-login.yml fires on a replayed default-password attempt,
# and stays quiet on the real admin's sign-in lines. Replays the files and mail servers' sign-in logs.
set -uo pipefail
cd "$(dirname "$0")/.."
P="${LAB_PREFIX:-clab-valmora-}"; RULE=detections/default-user-login.yml
# 1. The rule itself, on fixed sample lines (no lab needed).
good='[2026/12/31 17:40:02] Auth: [SMB2,(null)] user [VALMORA]\[vadmin] at [Thu, 31 Dec 2026 17:40:02 UTC] with [NTLMv2] status [NT_STATUS_OK]'
bad='[2026/12/31 17:40:01] Auth: [SMB2,(null)] user [VALMORA]\[admin] at [Thu, 31 Dec 2026 17:40:01 UTC] with [NTLMv2] status [NT_STATUS_WRONG_PASSWORD]'
printf '%s\n' "$good" | python3 detections/replay.py "$RULE" >/dev/null && { echo "FAIL: the rule fires on the real admin"; exit 1; }
printf '%s\n' "$bad"  | python3 detections/replay.py "$RULE" >/dev/null || { echo "FAIL: the rule misses a default user name"; exit 1; }
echo "ok    rule: fires on 'admin', quiet on 'vadmin'"
# 2. The lab's own logs, after tests/default-passwords.sh has tried the defaults.
docker inspect "${P}files" >/dev/null 2>&1 || { echo "SKIP: lab not running, sample lines only"; exit 0; }
{ docker exec "${P}files" sh -c 'cat /var/log/samba/log.* 2>/dev/null; cat /var/log/auth.log 2>/dev/null'
  docker exec "${P}mail"  sh -c 'cat /var/log/mail.log /var/log/auth.log 2>/dev/null'; } > /tmp/valmora-replay.log
out=$(python3 detections/replay.py "$RULE" < /tmp/valmora-replay.log)
if [ -n "$out" ]; then echo "ok    replay: $(printf '%s\n' "$out" | wc -l) alerts from the lab's logs"; printf '%s\n' "$out" | head -3
  echo "PASS"; exit 0
else echo "FAIL: no alert in the lab's logs (run tests/default-passwords.sh first)"; exit 1; fi
