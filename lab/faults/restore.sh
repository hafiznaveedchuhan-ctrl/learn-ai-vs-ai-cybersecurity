#!/usr/bin/env bash
# Step 8: undo every fault that plant.sh planted (lab/faults/.planted), newest first, and prove each one is gone.
# Usage: bash lab/faults/restore.sh [--all]   (--all also undoes every fault in the catalogue, for a lab in an
# unknown state; each undo is safe to run when its fault isn't there).
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
. faults/catalogue.sh
STATE=faults/.planted
if [ "${1:-}" = --all ]; then LIST="$FAULTS_1 $FAULTS_2 $FAULTS_3 $FAULTS_4 $FAULTS_5"
else LIST=$([ -s "$STATE" ] && tac "$STATE"); fi
[ -z "$LIST" ] && { echo "Nothing planted."; exit 0; }
bad=0
for f in $LIST; do
  if "${f}_broken" 2>/dev/null; then
    "${f}_undo" >/dev/null 2>&1; sleep 1
    if "${f}_broken" 2>/dev/null; then echo "  $f: STILL BROKEN"; bad=1; else echo "  $f: restored"; fi
  else [ "${1:-}" = --all ] || echo "  $f: was already fixed"; fi
done
[ "$bad" = 0 ] && rm -f "$STATE"
echo "Waiting 10 s for OSPF and the tunnels to settle..."; sleep 10
exit $bad
