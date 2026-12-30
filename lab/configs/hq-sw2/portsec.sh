#!/bin/sh
# Port security on hq-sw2's ATM access ports (step 4). Usage: portsec.sh PORT [MAC]
# Each ATM port accepts ONE device. With no MAC given, the first device heard on the port is pinned ("sticky").
# A frame from any other MAC address is a violation: the port is shut down (err-disabled) and logged.
# Bring a port back after the cause is fixed: portsec.sh --clear PORT
# IOS form: ios/access.txt (switchport port-security maximum 1, mac-address sticky, violation shutdown).
set -eu
STATE=/run/portsec
mkdir -p "$STATE"

if [ "${1:-}" = "--clear" ]; then
  p="$2"
  nft delete table bridge "portsec_$p" 2>/dev/null || true
  rm -f "$STATE/$p.mac" "$STATE/$p.violation"
  ip link set "$p" up
  echo "$(hostname): $p cleared and back up; the next device heard is pinned again (run portsec.sh $p)"
  exit 0
fi

p="${1:?usage: portsec.sh PORT [MAC]}"
mac="${2:-}"
if [ -z "$mac" ]; then
  # Sticky: wait up to 20 s for the first address the switch learns on this port.
  for i in $(seq 20); do
    mac=$(bridge fdb show brport "$p" 2>/dev/null | awk '$0 !~ /permanent/ {print $1; exit}')
    [ -n "$mac" ] && break
    sleep 1
  done
  [ -n "$mac" ] || { echo "portsec.sh: nothing heard on $p yet, give the MAC: portsec.sh $p <mac>" >&2; exit 1; }
fi
echo "$mac" > "$STATE/$p.mac"

nft -f - <<NFT
table bridge portsec_$p
delete table bridge portsec_$p
table bridge portsec_$p {
  chain in {
    type filter hook prerouting priority -190; policy accept;
    iifname "$p" ether saddr $mac accept
    iifname "$p" counter log prefix "PORTSEC-VIOLATION $p " drop
  }
}
NFT

# Violation mode shutdown: a watcher takes the port down at the first frame from a second address.
(
  while :; do
    n=$(nft list chain bridge "portsec_$p" in 2>/dev/null | awk '/counter/ {for (i=1;i<=NF;i++) if ($i=="packets") print $(i+1)}')
    [ -z "$n" ] && exit 0                       # rule removed (--clear): stop watching
    if [ "${n:-0}" -gt 0 ]; then
      ip link set "$p" down
      echo "$(date -u +%FT%TZ) $p err-disabled: frame from a MAC other than $mac" | tee "$STATE/$p.violation" | logger -t portsec
      exit 0
    fi
    sleep 1
  done
) >/dev/null 2>&1 &
echo "$(hostname): port security on $p, allowed $mac, violation shutdown"
