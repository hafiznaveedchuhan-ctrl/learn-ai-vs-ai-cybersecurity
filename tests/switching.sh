#!/usr/bin/env bash
# Step 3: checks the HQ switches against the design call: VLANs, trunk, root bridge, BPDU guard and the LACP bundle.
# Run with the lab up (lab/up.sh). Exit code 0 means every check passed.
set -uo pipefail
fail=0
check() { if eval "$2" >/dev/null 2>&1; then echo "PASS  $1"; else echo "FAIL  $1"; fail=1; fi; }
s1=clab-valmora-hq-sw1; s2=clab-valmora-hq-sw2
for s in $s1 $s2; do
  for v in 10 20 30 40 50 60; do check "$s: VLAN $v on the bridge" "docker exec $s bridge vlan show dev br0 | grep -qw $v"; done
  check "$s: no port in VLAN 1"           "! docker exec $s bridge vlan show | awk 'NR>1{print \$2}' | grep -qx 1"
  check "$s: trunk bond0 native 999"      "docker exec $s bridge vlan show dev bond0 | grep -E '\\b999\\b' | grep -q 'PVID'"
  check "$s: spanning tree on"            "[ \"\$(docker exec $s cat /sys/class/net/br0/bridge/stp_state)\" != 0 ]"
  check "$s: LACP bundle, both links up"  "[ \"\$(docker exec $s grep -c 'MII Status: up' /proc/net/bonding/bond0)\" -ge 3 ]"
done
check "hq-sw1 is the root bridge" "[ \"\$(docker exec $s1 cat /sys/class/net/br0/bridge/root_id)\" = \"\$(docker exec $s1 cat /sys/class/net/br0/bridge/bridge_id)\" ]"
check "hq-sw2 priority 8192 (backup root)" "[ \"\$(docker exec $s2 cat /sys/class/net/br0/bridge/priority)\" = 8192 ]"
check "BPDU guard on hq-sw1's access ports" "[ \"\$(docker exec $s1 cat /sys/class/net/eth3/brport/bpdu_guard)\" = 1 ]"
check "BPDU guard on hq-sw2's access ports" "[ \"\$(docker exec $s2 cat /sys/class/net/eth3/brport/bpdu_guard)\" = 1 ]"
check "hq-sw1 trunk to hq-rtr allows only our VLANs" "[ \"\$(docker exec $s1 bridge vlan show dev eth1 | grep -oE '\\b[0-9]+\\b' | grep -vx 1 | sort -n | tr '\\n' ' ')\" = '10 20 30 40 50 60 999 ' ]"
exit $fail
