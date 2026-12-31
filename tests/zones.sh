#!/usr/bin/env bash
# Step 6: test every allow and every deny rule of the access lists, one line each (rule ids from
# lab/configs/hq-rtr/nftables.nft and lab/configs/br*-rtr/nftables.nft).
# (Step 3 tested that no zone could reach another with no router between the VLANs; since step 6 the router routes
#  between zones, and each path must match the rule that allows or denies it.)
# How a TCP test reads the answer: the rules drop silently, so a blocked connection TIMES OUT; a connection the rules
# allow reaches the host, which accepts it, or refuses it if nothing listens on that port yet: both mean "reached".
# Needs the lab up with servers: lab/up.sh --servers. Tests whose host isn't running print SKIP.
# Usage: bash tests/zones.sh [file]   (also writes the results to the file)
set -uo pipefail
out="${1:-}"
pass=0; fail=0; skip=0
declare -A IP=(
  [hq-staff1]=10.66.0.10 [br1-staff1]=10.66.1.10 [br2-staff1]=10.66.2.10 [br3-staff1]=10.66.3.10
  [dc1]=10.66.0.40 [files]=10.66.0.41 [web]=10.66.0.42 [mail]=10.66.0.43 [atm-ctl]=10.66.0.45
  [hq-atm1]=10.66.0.70 [hq-guest1]=10.66.0.100 [hq-voice1]=10.66.0.140 [hq-admin]=10.66.0.170 [radius]=10.66.0.171
  [hq-rtr]=10.66.0.33 [br1-rtr]=10.66.1.1 [kali]=203.0.113.40 [hq-rtr-outside]=203.0.113.2
)
# The host that answers for an address (atm-ctl is served by the files server until it has its own).
owner(){ case "$1" in atm-ctl) echo files ;; hq-rtr-outside) echo hq-rtr ;; *) echo "$1" ;; esac; }
up(){ docker inspect "clab-valmora-$1" >/dev/null 2>&1; }
# tcp <from> <to> <port>: prints reached or blocked
tcp(){ local r; r=$(docker exec "clab-valmora-$1" bash -c "timeout 3 bash -c '</dev/tcp/${IP[$2]}/$3' 2>&1; echo rc=\$?" 2>/dev/null)
  case "$r" in *rc=0*|*refused*) echo reached ;; *rc=124*) echo blocked ;; *) echo "error: ${r//$'\n'/ }" ;; esac; }
icmp(){ docker exec "clab-valmora-$1" ping -c 2 -W 1 -q "${IP[$2]}" >/dev/null 2>&1 && echo reached || echo blocked; }
# t <rule> <expect> <from> <to> <tcp port|icmp> <what>
t(){ local rule=$1 want=$2 from=$3 to=$4 port=$5 what=$6 got
  if ! up "$from" || ! up "$(owner "$to")"; then printf 'SKIP  %-4s %-60s (%s or %s not running)\n' "$rule" "$what" "$from" "$(owner "$to")"; skip=$((skip+1)); return; fi
  if [ "$port" = icmp ]; then got=$(icmp "$from" "$to"); else got=$(tcp "$from" "$to" "$port"); fi
  if [ "$got" = "$want" ]; then printf 'PASS  %-4s %-60s %s\n' "$rule" "$what" "$got"; pass=$((pass+1))
  else printf 'FAIL  %-4s %-60s expected %s, got %s\n' "$rule" "$what" "$want" "$got"; fail=$((fail+1)); fi; }
tmp=$(mktemp)
{
echo "== allow rules (each must be reached) =="
t A1 reached hq-admin   br1-rtr    22   "admin SSH to a branch router"
t A1 reached hq-admin   web        22   "admin SSH to a server"
t A3 reached hq-admin   br1-staff1 icmp "admin ping to a branch desktop"
t S1 reached hq-staff1  web        443  "HQ staff to the banking app (HTTPS)"
t S1 reached br1-staff1 web        80   "branch staff to the web server (HTTP)"
t S2 reached br2-staff1 files      445  "branch staff to the file server (SMB)"
t S3 reached hq-staff1  kali       443  "staff to the internet, HTTPS (through PAT)"
t S4 reached br1-staff1 br3-staff1 icmp "staff desktops ping each other across sites"
t T1 reached hq-atm1    atm-ctl    8443 "ATM to the ATM controller"
t G1 reached hq-guest1  kali       80   "guest to the internet (through PAT)"
t R0 reached hq-staff1  hq-rtr     53   "staff to the DNS server (router service)"
echo
echo "== deny rules (each must be blocked) =="
t S1 blocked hq-staff1  web        22   "staff SSH to the web server (only 80/443 allowed)"
t S2 blocked br2-staff1 files      139  "staff to the file server's old NetBIOS port"
t S3 blocked hq-staff1  kali       22   "staff SSH out to the internet"
t D1 blocked hq-staff1  mail       25   "staff straight to the mail server"
t D1 blocked br1-staff1 atm-ctl    8443 "staff to the ATM controller"
t D1 blocked hq-staff1  hq-admin   22   "staff into the management VLAN"
t D1 blocked br3-staff1 radius     1812 "branch staff to the RADIUS server"
t D1 blocked hq-staff1  web        icmp "staff ping to a server (no rule allows it)"
t T1 blocked hq-atm1    web        443  "ATM to the web server"
t T1 blocked hq-atm1    kali       443  "ATM to the internet"
t G1 blocked hq-guest1  web        443  "guest to the banking app"
t G1 blocked hq-guest1  files      445  "guest to the file server"
t G1 blocked hq-guest1  br1-staff1 icmp "guest ping to a branch desktop"
t G1 blocked hq-guest1  hq-admin   22   "guest into the management VLAN"
t D1 blocked hq-voice1  web        443  "voice VLAN to the web server"
t D1 blocked hq-voice1  kali       443  "voice VLAN to the internet"
t D1 blocked dc1        kali       443  "a server to the internet"
t RT blocked hq-staff1  hq-rtr     22   "staff SSH to the HQ router (admin only)"
t RT blocked br2-staff1 br1-rtr    22   "staff SSH to a branch router (admin only)"
t RT blocked kali       hq-rtr-outside 22 "the internet to the HQ router's outside address"
t B5 blocked br1-staff1 br2-staff1 445  "branch to branch directly (only pings)"
echo
date -u +"tested %Y-%m-%d %H:%M UTC"
echo "pass $pass, fail $fail, skip $skip"
} | tee "$tmp"
[ -n "$out" ] && cp "$tmp" "$out"
grep -q "^FAIL" "$tmp" && { rm -f "$tmp"; exit 1; }
rm -f "$tmp"; exit 0
