#!/usr/bin/env bash
# Fixed addresses from the step 2 plan (10.66.0.0/24 is HQ; each zone is a /27; the gateway is the zone's first host).
# Applied by lab/up.sh. Since step 6, the desktops (hq-staff1, hq-guest1, hq-voice1, br*-staff1) get theirs from DHCP
# (lab/configs/desktops/dhcp.sh); what is left here are servers, the admin desktop, the ATM and the outside attacker.
# host            address            gateway
set -uo pipefail
while read -r host addr gw extra; do
  [ -z "$host" ] && continue
  c="clab-valmora-$host"
  docker inspect "$c" >/dev/null 2>&1 || continue   # servers only exist with lab/up.sh --servers
  docker exec "$c" sh -c "ip addr flush dev eth1 && ip addr add $addr dev eth1 && ip link set eth1 up && ip route replace default via $gw" \
    || echo "  $host: address not set"
  # A second address on the same host (see the comment on its line).
  [ -n "${extra:-}" ] && docker exec "$c" ip addr add "$extra" dev eth1
done <<'HOSTS'
hq-admin    10.66.0.170/27   10.66.0.161
radius      10.66.0.171/27   10.66.0.161
dc1         10.66.0.40/27    10.66.0.33
files       10.66.0.41/27    10.66.0.33    10.66.0.45/27
web         10.66.0.42/27    10.66.0.33
mail        10.66.0.43/27    10.66.0.33
juice       10.66.0.44/27    10.66.0.33
hq-atm1     10.66.0.70/27    10.66.0.65
kali        203.0.113.40/27  203.0.113.33
HOSTS
# 10.66.0.45 is the ATM controller's address in the plan. The lab has no ATM controller yet, so the files server
# answers on it, which lets tests/zones.sh test the ATM rule. Give it its own server when you build one.
# hq-atm1 keeps a fixed address: port security pins it (step 4), and an ATM should never depend on DHCP.
