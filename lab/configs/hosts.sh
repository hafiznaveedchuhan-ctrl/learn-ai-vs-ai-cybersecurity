#!/usr/bin/env bash
# Each HQ host's address from the step 2 plan (10.66.0.0/24 is HQ; each zone is a /27; the gateway is the zone's first host).
# Applied by lab/up.sh; from step 6, DHCP hands out these addresses instead (the servers keep reservations).
# host            zone      address           gateway
set -uo pipefail
while read -r host addr gw; do
  [ -z "$host" ] && continue
  c="clab-valmora-$host"
  docker inspect "$c" >/dev/null 2>&1 || continue   # servers only exist with lab/up.sh --servers
  docker exec "$c" sh -c "ip addr flush dev eth1 && ip addr add $addr dev eth1 && ip link set eth1 up && ip route replace default via $gw" \
    || echo "  $host: address not set"
done <<'HOSTS'
hq-staff1   10.66.0.10/27    10.66.0.1
hq-admin    10.66.0.170/27   10.66.0.161
radius      10.66.0.171/27   10.66.0.161
dc1         10.66.0.40/27    10.66.0.33
files       10.66.0.41/27    10.66.0.33
web         10.66.0.42/27    10.66.0.33
mail        10.66.0.43/27    10.66.0.33
juice       10.66.0.44/27    10.66.0.33
hq-atm1     10.66.0.70/27    10.66.0.65
hq-guest1   10.66.0.100/27   10.66.0.97
hq-voice1   10.66.0.140/27   10.66.0.129
br1-staff1  10.66.1.10/27    10.66.1.1
br2-staff1  10.66.2.10/27    10.66.2.1
br3-staff1  10.66.3.10/27    10.66.3.1
HOSTS
