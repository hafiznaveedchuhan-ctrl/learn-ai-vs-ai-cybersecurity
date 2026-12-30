#!/usr/bin/env bash
# Step 4: port security on hq-sw2 eth3 (hq-atm1's port). A second MAC on the port must shut it.
# Needs the lab up (lab/up.sh). Usage: bash tests/port-security.sh [file]  (also writes the switch's status to the file)
set -uo pipefail
SW=clab-valmora-hq-sw2; A=clab-valmora-hq-atm1; out="${1:-/dev/null}"
pass=0; fail=0
ok()  { echo "PASS  $1"; pass=$((pass+1)); }
bad() { echo "FAIL  $1"; fail=$((fail+1)); }
st=$(docker exec "$SW" sh /etc/switch/portsec-status.sh eth3)
grep -q "Secure-up" <<<"$st" && ok "ATM port up with one pinned MAC" || bad "ATM port not secure-up at the start"
# A second device behind the ATM port: a macvlan in the ATM container with another MAC address.
docker exec "$A" sh -c 'ip link add link eth1 name second address 02:00:00:00:0b:22 type macvlan mode bridge;
  ip addr add 10.66.0.71/27 dev second; ip link set second up; sleep 2; ping -c3 -W1 -I second 10.66.0.65' >/dev/null 2>&1
sleep 3
st=$(docker exec "$SW" sh /etc/switch/portsec-status.sh eth3); echo "$st" > "$out"
grep -q "Secure-shutdown" <<<"$st" && ok "second MAC: port shut (err-disabled)" || bad "second MAC did not shut the port"
[ "$(docker exec "$SW" cat /sys/class/net/eth3/operstate)" = down ] && ok "eth3 is down" || bad "eth3 is still up"
# Clean up and recover, as a technician would.
docker exec "$A" ip link del second 2>/dev/null
docker exec "$SW" sh /etc/switch/portsec.sh --clear eth3 >/dev/null
docker exec "$A" ping -c1 -W1 10.66.0.65 >/dev/null 2>&1
docker exec "$SW" sh /etc/switch/portsec.sh eth3 >/dev/null && ok "port cleared and the ATM pinned again" || bad "could not re-arm port security"
echo "$pass passed, $fail failed"; [ "$fail" -eq 0 ]
