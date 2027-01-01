#!/usr/bin/env bash
# Step 19: the attacker's cross-zone matrix. For every pair of zones, try the move a foothold would try and
# assert it is BLOCKED unless it is a listed business flow. The crown jewel is the payments server: from a
# staff desktop (the rival bank's exact starting point), no route may reach it directly.
#
# Reads like tests/zones.sh: drops time out (blocked); an allowed path reaches the host (reached/refused).
# Needs the lab up with servers and the step-19 payments rules applied: lab/up.sh --servers, then
# lab/configs/firewall/segmentation.nft. Hosts not running print SKIP.
# Usage: bash tests/segmentation.sh [file]   (default evidence/segmentation.txt)
set -uo pipefail
out="${1:-evidence/segmentation.txt}"
pass=0; fail=0; skip=0
declare -A IP=(
  [hq-staff1]=10.66.0.10 [br1-staff1]=10.66.1.10 [br2-staff1]=10.66.2.10 [br3-staff1]=10.66.3.10
  [files]=10.66.0.41 [web]=10.66.0.42 [mail]=10.66.0.43 [pay]=10.66.0.44 [atm-ctl]=10.66.0.45
  [pay-proxy]=10.66.0.46 [hq-atm1]=10.66.0.70 [hq-guest1]=10.66.0.100 [hq-voice1]=10.66.0.140
  [hq-admin]=10.66.0.170 [radius]=10.66.0.171
)
owner(){ case "$1" in atm-ctl) echo files ;; pay) echo pay ;; pay-proxy) echo pay-proxy ;; *) echo "$1" ;; esac; }
up(){ docker inspect "clab-valmora-$1" >/dev/null 2>&1; }
tcp(){ local r; r=$(docker exec "clab-valmora-$1" bash -c "timeout 3 bash -c '</dev/tcp/${IP[$2]}/$3' 2>&1; echo rc=\$?" 2>/dev/null)
  case "$r" in *rc=0*|*refused*) echo reached ;; *rc=124*) echo blocked ;; *) echo "error: ${r//$'\n'/ }" ;; esac; }
icmp(){ docker exec "clab-valmora-$1" ping -c 2 -W 1 -q "${IP[$2]}" >/dev/null 2>&1 && echo reached || echo blocked; }
t(){ local rule=$1 want=$2 from=$3 to=$4 port=$5 what=$6 got
  if ! up "$from" || ! up "$(owner "$to")"; then printf 'SKIP  %-6s %-62s (%s or %s down)\n' "$rule" "$what" "$from" "$(owner "$to")"; skip=$((skip+1)); return; fi
  if [ "$port" = icmp ]; then got=$(icmp "$from" "$to"); else got=$(tcp "$from" "$to" "$port"); fi
  if [ "$got" = "$want" ]; then printf 'PASS  %-6s %-62s %s\n' "$rule" "$what" "$got"; pass=$((pass+1))
  else printf 'FAIL  %-6s %-62s expected %s, got %s\n' "$rule" "$what" "$want" "$got"; fail=$((fail+1)); fi; }
mkdir -p "$(dirname "$out")"; tmp=$(mktemp)
{
echo "== payments server: the crown jewel (only the access proxy may reach it) =="
t P1  reached pay-proxy  pay       8443 "access proxy to payments (the one allowed path)"
t P9  blocked hq-staff1  pay       8443 "staff desktop straight to payments (the rival-bank move)"
t P9  blocked br1-staff1 pay       8443 "branch staff to payments"
t P9  blocked hq-guest1  pay       8443 "guest to payments"
t P9  blocked hq-atm1    pay       8443 "ATM to payments"
t P9  blocked hq-voice1  pay       8443 "voice VLAN to payments"
t P9  blocked hq-staff1  pay       22   "staff SSH to payments"
t P10 blocked pay        hq-staff1 445  "payments back to a staff desktop (no lateral egress)"
echo
echo "== lateral movement an attacker on a staff desktop would try =="
t D1  blocked hq-staff1  mail      25   "staff to the mail server (SMTP)"
t D1  blocked hq-staff1  hq-admin  22   "staff into the management VLAN"
t D1  blocked br1-staff1 atm-ctl   8443 "staff to the ATM controller"
t D1  blocked br3-staff1 radius    1812 "staff to RADIUS"
t B5  blocked br1-staff1 br2-staff1 445 "branch-to-branch SMB (desktops shouldn't share)"
echo
echo "== needed business flows still work (segmentation didn't break the bank) =="
t S1  reached hq-staff1  web       443  "staff to the banking web app"
t S2  reached br2-staff1 files     445  "staff to the file server (SMB)"
t T1  reached hq-atm1    atm-ctl   8443 "ATM to its controller"
echo
echo "== guest and voice stay walled off =="
t G1  blocked hq-guest1  web       443  "guest to the banking app"
t G1  blocked hq-guest1  files     445  "guest to the file server"
t D1  blocked hq-voice1  web       443  "voice VLAN to the web server"
echo
date -u +"tested %Y-%m-%d %H:%M UTC"
echo "pass $pass, fail $fail, skip $skip"
} | tee "$tmp"
cp "$tmp" "$out"
grep -q "^FAIL" "$tmp" && { rm -f "$tmp"; exit 1; }
rm -f "$tmp"; exit 0
