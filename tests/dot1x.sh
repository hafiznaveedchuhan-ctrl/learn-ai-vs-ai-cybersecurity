#!/usr/bin/env bash
# Step 4: 802.1X on hq-sw1 eth3 (hq-staff1's port) and the RADIUS server.
# Checks: radtest accept and reject, a signed-in desktop's frames pass the switch, a failed sign-in's frames don't.
# Until the router routes VLAN 10 (step 6) the gateway won't answer, so "passes" is read from the switch itself:
# a frame that gets through is learned in hq-sw1's address table; a blocked frame never is.
# Needs the lab up (lab/up.sh). Passwords come from lab/secrets/ and are never printed.
set -uo pipefail
cd "$(dirname "$0")/../lab"
pass=0; fail=0
ok()  { echo "PASS  $1"; pass=$((pass+1)); }
bad() { echo "FAIL  $1"; fail=$((fail+1)); }
R=clab-valmora-radius; SW=clab-valmora-hq-sw1; D=clab-valmora-hq-staff1
SECRET=$(cat secrets/radius-secret); read -r USER PASS < secrets/radius-users.txt
GW=10.66.0.1
MAC=$(docker exec "$D" cat /sys/class/net/eth1/address)
passes() {   # 0 if the desktop's frames get through hq-sw1 eth3
  docker exec "$SW" bridge fdb del "$MAC" dev eth3 master 2>/dev/null
  docker exec "$D" ping -c2 -W1 "$GW" >/dev/null 2>&1
  docker exec "$SW" bridge fdb show brport eth3 | grep -i "$MAC" >/dev/null
}

r=$(docker exec "$R" radtest "$USER" "$PASS" 127.0.0.1 0 "$SECRET" 0 127.0.0.1 2>&1)
grep -q "Received Access-Accept" <<<"$r" && ok "radtest: right password gets Access-Accept" || bad "radtest: no Access-Accept"
r=$(docker exec "$R" radtest "$USER" "not-$PASS" 127.0.0.1 0 "$SECRET" 0 127.0.0.1 2>&1)
grep -q "Received Access-Reject" <<<"$r" && ok "radtest: wrong password gets Access-Reject" || bad "radtest: no Access-Reject"

signin() { echo "$1 $2" | docker exec -i "$D" sh /usr/local/bin/dot1x-supplicant.sh >/dev/null; sleep 10; }
signin "$USER" "$PASS"
docker exec "$D" grep -q "EAP-SUCCESS" /run/wpa-eth1.log && ok "hq-staff1 signs in (EAP success)" || bad "hq-staff1 sign-in failed"
passes && ok "signed in: hq-staff1's frames pass the switch into VLAN 10" || bad "signed in, but the switch drops hq-staff1"

signin "$USER" "wrong-$PASS"
docker exec "$D" sh -c 'tail -5 /run/wpa-eth1.log' | grep "EAP-FAILURE" >/dev/null && ok "wrong password: sign-in refused" || bad "wrong password was not refused"
passes && bad "refused, but hq-staff1's frames still pass" || ok "refused: hq-staff1 gets no network (design call)"
docker exec "$SW" nft list chain bridge dot1x gate | grep "DOT1X-BLOCK" >/dev/null && ok "switch logs blocked frames (DOT1X-BLOCK)" || bad "no block rule on hq-sw1"

signin "$USER" "$PASS"   # leave the desktop signed in
echo "$pass passed, $fail failed"; [ "$fail" -eq 0 ]
