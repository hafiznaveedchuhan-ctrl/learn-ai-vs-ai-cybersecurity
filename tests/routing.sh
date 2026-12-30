#!/usr/bin/env bash
# Step 5: routing between sites. Needs the lab up (lab/up.sh).
#   1. every site reaches every other site (staff desktop to staff desktop)
#   2. HQ sees each branch as ONE summary route (10.66.N.0/24) learned by OSPF
#   3. the floating static on br1 stays out of the routing table while OSPF is up
#   4. link failure: br1's link to HQ goes down, OSPF moves to the backup path through br2; pings lost are counted
#   5. OSPF failure on br1: the floating static route takes over; pings lost are counted
#   6. router failure: hq-rtr (VRRP master) is frozen, hq-rtr2 takes over 10.66.0.1; pings lost are counted
# Usage: bash tests/routing.sh [evidence-dir]   (with a directory, also saves the routing tables before and after each failure)
set -uo pipefail
EV="${1:-}"; [ -n "$EV" ] && mkdir -p "$EV"
pass=0; fail=0
ok()  { echo "PASS  $1"; pass=$((pass+1)); }
bad() { echo "FAIL  $1"; fail=$((fail+1)); }
X()   { docker exec "clab-valmora-$1" sh -c "$2"; }
V()   { X "$1" "$2" >/dev/null 2>&1; }   # a vtysh change; its output is not needed
save(){ [ -n "$EV" ] && X "$1" "vtysh -c 'show ip route'" > "$EV/$2.txt" 2>&1; return 0; }
lost(){ awk '/packets transmitted/ {print $1-$4}'; }   # sent minus received from ping's summary line

declare -A IP=([hq-staff1]=10.66.0.10 [br1-staff1]=10.66.1.10 [br2-staff1]=10.66.2.10 [br3-staff1]=10.66.3.10)
sleep 2
# 1. every site to every other site
for a in "${!IP[@]}"; do for b in "${!IP[@]}"; do
  [ "$a" = "$b" ] && continue
  X "$a" "ping -c2 -W1 ${IP[$b]}" >/dev/null 2>&1 && ok "$a reaches $b" || bad "$a can't reach $b"
done; done

# 2. one summary route per branch at HQ
rt=$(X hq-rtr "vtysh -c 'show ip route ospf'")
for n in 1 2 3; do
  grep -q "O>\* 10.66.$n.0/24" <<<"$rt" && ! grep -q "10.66.$n.0/27" <<<"$rt" \
    && ok "HQ sees branch $n as one route, 10.66.$n.0/24" || bad "HQ doesn't see branch $n as one summary"
done
for r in hq-rtr hq-rtr2 br1-rtr br2-rtr br3-rtr; do save "$r" "route-$r-normal"; done

# 3. the floating static is configured but not selected while OSPF is up
st=$(X br1-rtr "vtysh -c 'show ip route 10.66.0.0/24'")
grep -q '"ospf"\|Known via "ospf"' <<<"$st" && ! grep -q 'Known via "static".*selected' <<<"$st" \
  && ok "br1: OSPF route to HQ is in use, the floating static (AD 250) is not" || bad "br1: floating static unexpectedly in use"

# 4. link failure: br1's main link down, OSPF reroutes through br2
X br1-staff1 "ping -i 0.2 -c 75 -W1 10.66.0.10 > /tmp/link.txt 2>&1" &
sleep 3; V br1-rtr "vtysh -c 'conf t' -c 'interface eth1' -c 'shutdown'"; sleep 12
wait; n=$(X br1-staff1 "cat /tmp/link.txt" | lost)
save br1-rtr "route-br1-rtr-link-down"; save hq-rtr "route-hq-rtr-link-down"
X br1-rtr "vtysh -c 'show ip route 10.66.0.0/24'" | grep -q "10.66.250.242" && ok "link down: br1 reaches HQ through br2" || bad "link down: br1 didn't reroute through br2"
echo "      link failure: $n of 75 pings lost (5 per second)"; [ -n "$EV" ] && echo "link failure (br1 eth1 shut): $n of 75 pings lost at 5 per second" >> "$EV/failover-counts.txt"
V br1-rtr "vtysh -c 'conf t' -c 'interface eth1' -c 'no shutdown'"; sleep 8

# 5. OSPF failure on br1: the floating static takes over
X br1-staff1 "ping -i 0.2 -c 75 -W1 10.66.0.10 > /tmp/float.txt 2>&1" &
sleep 3; for i in eth1 eth4 eth5; do V br1-rtr "vtysh -c 'conf t' -c 'interface $i' -c 'no ip ospf area 0'"; done; sleep 12
wait; n=$(X br1-staff1 "cat /tmp/float.txt" | lost)
save br1-rtr "route-br1-rtr-ospf-down"; save br2-rtr "route-br2-rtr-ospf-down"
X br1-rtr "vtysh -c 'show ip route 10.66.0.0/24'" | grep -q 'Known via "static", distance 250' && ok "OSPF down on br1: the floating static (AD 250) is now the route to HQ" || bad "floating static didn't take over"
echo "      OSPF failure on br1: $n of 75 pings lost"; [ -n "$EV" ] && echo "OSPF failure on br1 (floating static takes over): $n of 75 pings lost at 5 per second" >> "$EV/failover-counts.txt"
for i in eth1 eth4 eth5; do V br1-rtr "vtysh -c 'conf t' -c 'interface $i' -c 'ip ospf area 0'"; done; sleep 10

# 6. router failure: hq-rtr loses power (all its cables go dead), hq-rtr2 takes over the staff gateway.
#    (docker pause would freeze FRR but the kernel would keep forwarding, which is not a real failure.)
X hq-staff1 "ping -i 0.2 -c 75 -W1 10.66.2.10 > /tmp/vrrp.txt 2>&1" &
sleep 3; X hq-rtr "for i in eth1 eth2 eth3 eth4; do ip link set \$i down; done"; sleep 12
st=$(X hq-rtr2 "vtysh -c 'show vrrp'")
wait; n=$(X hq-staff1 "cat /tmp/vrrp.txt" | lost)
save hq-rtr2 "route-hq-rtr2-master-down"
grep -q "Status (v4) *Master" <<<"$st" && ok "hq-rtr down: hq-rtr2 is VRRP master for 10.66.0.1" || bad "hq-rtr2 didn't take over"
[ -n "$EV" ] && echo "$st" > "$EV/vrrp-hq-rtr2-after.txt"
echo "      router failure: $n of 75 pings lost"; [ -n "$EV" ] && echo "router failure (hq-rtr down, VRRP to hq-rtr2): $n of 75 pings lost at 5 per second" >> "$EV/failover-counts.txt"
X hq-rtr "for i in eth1 eth2 eth3 eth4; do ip link set \$i up; done"; sleep 8
X hq-rtr "vtysh -c 'show vrrp'" | grep -q "Status (v4) *Master" && ok "hq-rtr back: it takes the gateway back (preempt)" || bad "hq-rtr didn't take the gateway back"

echo "$pass passed, $fail failed"; [ "$fail" -eq 0 ]
