#!/usr/bin/env bash
# Step 8, instruction 5: plant the timed lab's five faults, one per CCNA domain, and seal what was planted.
# Usage (from the fork's top folder): bash lab/faults/plant.sh [--pick d1a,d2c,d3b,d4a,d5c]
#   Without --pick, one fault per domain is chosen at random from lab/faults/catalogue.sh.
# Writes the sealed record to step-08-troubleshoot-the-whole-network/evidence/planted.md (the agent doesn't show it
# to the learner until the learner says "done"), and the list of planted faults to lab/faults/.planted (git-ignored),
# which restore.sh reads. Refuses to plant over faults that are already planted.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1          # lab/
. faults/catalogue.sh
STEP=../step-08-troubleshoot-the-whole-network
STATE=faults/.planted
if [ -s "$STATE" ]; then echo "Faults are already planted ($(tr '\n' ' ' < "$STATE")). Run lab/faults/restore.sh first."; exit 1; fi
PICK=""; [ "${1:-}" = --pick ] && PICK="${2:-}"
if [ -n "$PICK" ]; then FAULTS=$(echo "$PICK" | tr ',' ' ')
else
  FAULTS=""
  for d in 1 2 3 4 5; do eval "set -- \$FAULTS_$d"; FAULTS="$FAULTS $(printf '%s\n' "$@" | shuf -n1)"; done
fi
mkdir -p "$STEP/evidence"
started=$(date -u +%Y-%m-%dT%H:%M:%SZ)
{
  echo "# Planted faults (sealed until the learner says \"done\")"
  echo
  echo "Planted: $started by lab/faults/plant.sh. Undo: bash lab/faults/restore.sh"
  echo
  echo "| # | CCNA domain | Fault id | Device | What is broken | Took effect |"
  echo "| --- | --- | --- | --- | --- | --- |"
} > "$STEP/evidence/planted.md"
n=0; failed=0
for f in $FAULTS; do
  n=$((n+1))
  IFS='|' read -r dom dev what <<< "$("${f}_info")"
  if "${f}_plant" && sleep 1 && "${f}_broken"; then ok=yes; echo "$f" >> "$STATE"; else ok=NO; failed=1; fi
  echo "| $n | $dom | $f | $dev | $what | $ok |" >> "$STEP/evidence/planted.md"
done
cat >> "$STEP/evidence/planted.md" <<'MD'

The learner's job for each: symptom, the commands they named in order and why, cause, fix, proof (see the timed lab log).
MD
if [ "$failed" = 1 ]; then echo "A fault didn't take effect: see the planted.md table. Run restore.sh and try again."; exit 1; fi
echo "Planted $n faults at $started. The record is sealed in $STEP/evidence/planted.md. The clock starts now: one hour."
