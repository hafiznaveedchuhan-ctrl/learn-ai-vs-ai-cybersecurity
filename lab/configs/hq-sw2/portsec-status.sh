#!/bin/sh
# Like "show port-security interface": usage portsec-status.sh PORT
p="${1:?usage: portsec-status.sh PORT}"
S=/run/portsec
state=$(cat "/sys/class/net/$p/operstate" 2>/dev/null)
[ -f "$S/$p.violation" ] && status="Secure-shutdown" || status="Secure-$state"
count=$(nft list chain bridge "portsec_$p" in 2>/dev/null | awk '/counter/ {for (i=1;i<=NF;i++) if ($i=="packets") print $(i+1)}')
echo "Port Security              : Enabled"
echo "Port Status                : $status"
echo "Violation Mode             : Shutdown"
echo "Maximum MAC Addresses      : 1"
echo "Sticky MAC Address         : $(cat "$S/$p.mac" 2>/dev/null || echo none)"
echo "Security Violation Count   : ${count:-0}"
[ -f "$S/$p.violation" ] && echo "Last violation             : $(cat "$S/$p.violation")"
exit 0
