#!/usr/bin/env bash
# Step 13 (F-13-01): no documented default password works on any lab service. Each try runs inside the sealed lab,
# from a machine the zone rules let reach that service (tests/default-creds.txt), against the lab's own addresses only.
# A service that machine can't reach is NOT a pass: the test fails, because a blocked port proves nothing about the password.
set -uo pipefail
cd "$(dirname "$0")"
P="${LAB_PREFIX:-clab-valmora-}"
fail=0
while read -r svc srv addr from user pass; do
  case "$svc" in ''|\#*) continue ;; esac
  F="$P$from"
  docker inspect "$F" >/dev/null 2>&1 || { echo "FAIL  $svc $srv: $from is not running (lab/up.sh --servers)"; fail=1; continue; }
  case "$svc" in smb) port=445 ;; imaps) port=993 ;; ssh) port=22 ;; esac
  if ! docker exec "$F" timeout 4 bash -c "</dev/tcp/$addr/$port" 2>/dev/null; then
    echo "FAIL  $svc $srv: port $port not reachable from $from, so the password can't be tested"; fail=1; continue
  fi
  case "$svc" in
    smb)   docker exec "$F" smbclient -g -L "//$addr" -U "$user%$pass" -m SMB3 >/dev/null 2>&1 ;;
    imaps) docker exec "$F" curl -sk --max-time 40 -u "$user:$pass" "imaps://$addr/" >/dev/null 2>&1 ;;   # -k: the lab's self-signed certificate
    ssh)   docker exec "$F" sshpass -p "$pass" ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
             -o PreferredAuthentications=password,keyboard-interactive -o PubkeyAuthentication=no -o ConnectTimeout=5 \
             -o NumberOfPasswordPrompts=1 "$user@$addr" true >/dev/null 2>&1 ;;
  esac
  if [ $? -eq 0 ]; then echo "FAIL  $svc $srv: default $user / $pass WORKS (from $from)"; fail=1
  else echo "ok    $svc $srv: $user / $pass refused (from $from)"; fi
done < default-creds.txt
[ $fail -eq 0 ] && echo "PASS: no default password works" || echo "FAILED"
exit $fail
