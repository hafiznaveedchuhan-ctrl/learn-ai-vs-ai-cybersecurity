#!/usr/bin/env bash
# Step 6: the desktops get their address, gateway, DNS and NTP server by DHCP (DORA) instead of hosts.sh.
# HQ desktops are answered by hq-rtr directly; branch desktops through their router's DHCP relay.
# Run by lab/up.sh after services.sh. Usage: bash lab/configs/desktops/dhcp.sh [host...]
set -uo pipefail
HOSTS=("$@"); [ ${#HOSTS[@]} -eq 0 ] && HOSTS=(hq-staff1 hq-guest1 hq-voice1 br1-staff1 br2-staff1 br3-staff1 br4-staff1)
for h in "${HOSTS[@]}"; do
  c="clab-valmora-$h"
  docker inspect "$c" >/dev/null 2>&1 || continue
  # Forget any old address and lease, then ask: Discover, Offer, Request, Acknowledge.
  docker exec "$c" sh -c 'dhclient -r eth1 >/dev/null 2>&1; rm -f /var/lib/dhcp/dhclient.leases; ip addr flush dev eth1; ip link set eth1 up;
    timeout 30 dhclient -1 -v eth1' >/dev/null 2>&1 \
    && echo "  $h: $(docker exec "$c" ip -4 -o addr show eth1 | awk '{print $4}') by DHCP" \
    || echo "  $h: no DHCP answer"
done
