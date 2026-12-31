#!/bin/sh
# Step 6: one WireGuard tunnel interface from a branch to HQ (or HQ's end of it). Run by lab/up.sh on both routers.
# The router's private key comes in on stdin from lab/secrets/wg-<router>.key (git-ignored); only public keys are
# passed as arguments. Addresses and OSPF on the tunnel are in the router's frr.conf (wg0, wg1-3).
# Usage: sh wg.sh <ifname> <listen-port> <peer-public-key> <peer-WAN-address>:<peer-port>
# AllowedIPs 0.0.0.0/0 is safe here because each tunnel interface has exactly one peer: the interface, not the
# peer list, decides where a packet goes, and OSPF (which needs 224.0.0.5) picks the routes.
# IOS form (and the IPsec version CCNA expects): ios/vpn.txt
set -eu
IF="$1"; PORT="$2"; PEER="$3"; ENDPOINT="$4"
KEYFILE=$(mktemp); trap 'rm -f "$KEYFILE"' EXIT
umask 077; cat > "$KEYFILE"
[ -s "$KEYFILE" ] || { echo "wg.sh: no private key on stdin" >&2; exit 1; }
ip link del "$IF" 2>/dev/null || true
if [ "${WG_USERSPACE:-0}" = 1 ]; then wireguard-go "$IF"; else ip link add "$IF" type wireguard; fi
wg set "$IF" listen-port "$PORT" private-key "$KEYFILE" \
   peer "$PEER" endpoint "$ENDPOINT" allowed-ips 0.0.0.0/0 persistent-keepalive 25
# MTU: WAN 1500 minus WireGuard's 60 bytes of outer IPv4, UDP and WireGuard headers.
ip link set "$IF" mtu 1420 up
echo "$(hostname): $IF up, peer $ENDPOINT"
