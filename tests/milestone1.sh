#!/usr/bin/env bash
# Step 8: milestone 1's full check. Runs every lab test from steps 1 to 7, then checks that every OSPF neighbour is
# Full, every WireGuard tunnel has a recent handshake, and no step-8 fault is still planted.
# Run from the fork's top folder with the lab up (lab/up.sh), after the timed lab's fixes. Exit code 0 = all passed.
# Usage: bash tests/milestone1.sh [--quick]   (--quick skips routing.sh's link-failure test, which takes minutes)
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
QUICK=0; [ "${1:-}" = --quick ] && QUICK=1
results=(); fail=0
run(){ name=$1; shift
  if out=$("$@" 2>&1); then results+=("PASS  $name"); else results+=("FAIL  $name"); fail=1; fi
  echo "----- $name"; printf '%s\n' "$out" | grep -E '^(FAIL|SKIP)|pass [0-9]+|^tested' | head -20; }
up(){ docker exec "clab-valmora-$1" true 2>/dev/null; }

# Steps 1 to 6: each step's own test, where its devices are running.
run "step 1 SSH only (ssh-only.sh)"               bash tests/ssh-only.sh
if up hq-sw1; then
  run "step 3 switching (switching.sh)"           bash tests/switching.sh
  run "step 4 802.1X (dot1x.sh)"                  bash tests/dot1x.sh
  run "step 4 port security (port-security.sh)"   bash tests/port-security.sh
else results+=("SKIP  steps 3-4 switch tests (hq-sw1 isn't running)"); fi
if [ "$QUICK" = 1 ]; then results+=("SKIP  step 5 routing.sh (--quick)")
else run "step 5 routing (routing.sh)"            bash tests/routing.sh; fi
run "step 6 services and VPN (services.sh)"       bash tests/services.sh
run "step 6 access lists (zones.sh)"              bash tests/zones.sh

# OSPF: every router's neighbours are Full (nothing stuck in Init, ExStart or Exchange).
routers=$(docker ps --format '{{.Names}}' 2>/dev/null | sed -n 's/^clab-valmora-\(.*-rtr[0-9]*\)$/\1/p' | sort)
[ -z "$routers" ] && routers="hq-rtr hq-rtr2 br1-rtr br2-rtr br3-rtr br4-rtr"
for r in $routers; do
  up "$r" || continue
  nb=$(docker exec "clab-valmora-$r" vtysh -c 'show ip ospf neighbor' 2>/dev/null | awk 'NR>2 && NF')
  total=$(printf '%s\n' "$nb" | grep -c . ); full=$(printf '%s\n' "$nb" | grep -c 'Full/')
  if [ "$total" -gt 0 ] && [ "$total" = "$full" ]; then results+=("PASS  OSPF $r: $full neighbour(s), all Full")
  else results+=("FAIL  OSPF $r: $full of $total neighbour(s) Full"); fail=1; fi
done
# VPN: every tunnel on hq-rtr had a handshake in the last 3 minutes.
now=$(date +%s)
while read -r ifc; do
  [ -z "$ifc" ] && continue
  hs=$(docker exec clab-valmora-hq-rtr wg show "$ifc" latest-handshakes 2>/dev/null | awk '{print $2}' | head -1)
  if [ -n "$hs" ] && [ "$hs" -gt 0 ] && [ $((now - hs)) -lt 180 ]; then results+=("PASS  VPN hq-rtr $ifc: handshake $((now - hs)) s ago")
  else results+=("FAIL  VPN hq-rtr $ifc: no recent handshake"); fail=1; fi
done < <(docker exec clab-valmora-hq-rtr wg show interfaces 2>/dev/null | tr ' ' '\n')
# Step 8: nothing left planted.
if [ -s lab/faults/.planted ]; then results+=("FAIL  step 8: faults still planted ($(tr '\n' ' ' < lab/faults/.planted))"); fail=1
else results+=("PASS  step 8: no fault left planted"); fi

echo; echo "Milestone 1, $(date -u '+%Y-%m-%d %H:%M UTC'):"; printf '%s\n' "${results[@]}"
exit $fail
