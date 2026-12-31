#!/usr/bin/env bash
# Step 13: admin SSH needs a key AND a one-time code, root can't sign in, and passwords are refused. Runs from hq-admin.
set -uo pipefail
P="${LAB_PREFIX:-clab-valmora-}"; FROM="$P${TEST_FROM:-hq-admin}"; ADMIN="${VALMORA_ADMIN:-vadmin}"
SECRETS="$(cd "$(dirname "$0")/../lab/secrets" && pwd)"
OPTS="-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ConnectTimeout=5 -o NumberOfPasswordPrompts=1"
fail=0
check() {  # expect(0 = must work, 1 = must be refused), description, command run in hq-admin
  local want="$1" what="$2"; shift 2
  docker exec "$FROM" bash -c "$*" >/dev/null 2>&1; local got=$?
  if { [ "$want" = 0 ] && [ $got -eq 0 ]; } || { [ "$want" = 1 ] && [ $got -ne 0 ]; }; then echo "ok    $what"
  else echo "FAIL  $what"; fail=1; fi
}
for s in ${SERVERS:-dc1 files mail}; do
  a=$(grep -E "^\s*$s\s" "$(dirname "$0")/../lab/configs/hosts.sh" | awk '{print $2}' | cut -d/ -f1); a="${a:-$s}"
  check 1 "$s: root with the admin key is refused" "ssh $OPTS -o BatchMode=yes -i /root/.ssh/valmora-admin root@$a true"
  check 1 "$s: $ADMIN with a password only is refused" "sshpass -p 'Synthetic-Guess-2027!' ssh $OPTS -o PubkeyAuthentication=no $ADMIN@$a true"
  check 1 "$s: $ADMIN with the key but no code is refused" "ssh $OPTS -o BatchMode=yes -i /root/.ssh/valmora-admin $ADMIN@$a true"
  check 1 "$s: $ADMIN with the key and a wrong code is refused" "sshpass -p 000000 ssh $OPTS -i /root/.ssh/valmora-admin $ADMIN@$a true"
  code=$(docker exec -i "$FROM" sh -c 'read -r k; oathtool --totp "$k"' < "$SECRETS/server-admin.totp")
  check 0 "$s: $ADMIN with the key and the right code signs in" "sshpass -p $code ssh $OPTS -i /root/.ssh/valmora-admin $ADMIN@$a true"
done
[ $fail -eq 0 ] && echo "PASS: admin SSH needs a key and a second factor" || echo "FAILED"
exit $fail
