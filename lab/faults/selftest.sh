#!/usr/bin/env bash
# Step 8: prove every fault in the catalogue can be planted, takes effect, and is undone cleanly. Run on a healthy lab.
# Usage: bash lab/faults/selftest.sh [fault-id ...]
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
. faults/catalogue.sh
LIST="${*:-$FAULTS_1 $FAULTS_2 $FAULTS_3 $FAULTS_4 $FAULTS_5}"
pass=0; fail=0; skip=0
for f in $LIST; do
  dev=$("${f}_info" | cut -d'|' -f2)
  if ! docker exec "clab-valmora-$dev" true 2>/dev/null; then echo "SKIP  $f ($dev isn't running)"; skip=$((skip+1)); continue; fi
  if "${f}_broken" 2>/dev/null; then echo "FAIL  $f: already broken before planting"; fail=$((fail+1)); continue; fi
  "${f}_plant" >/dev/null 2>&1; sleep 2
  if ! "${f}_broken"; then echo "FAIL  $f: planting didn't take effect"; fail=$((fail+1)); "${f}_undo" >/dev/null 2>&1; continue; fi
  "${f}_undo" >/dev/null 2>&1; sleep 1
  if "${f}_broken" 2>/dev/null; then echo "FAIL  $f: undo didn't restore it"; fail=$((fail+1)); else echo "PASS  $f"; pass=$((pass+1)); fi
done
echo; echo "pass $pass, fail $fail, skip $skip"
[ "$fail" = 0 ]
