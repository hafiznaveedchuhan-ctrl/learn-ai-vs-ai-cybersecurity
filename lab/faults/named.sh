#!/usr/bin/env bash
# Step 8, instruction 5: the timed lab's log. The agent runs ONLY the exact command the learner names, through this
# script, so each command, the learner's reason and the output are recorded with the time.
# Usage: bash lab/faults/named.sh start                 (starts the clock)
#        bash lab/faults/named.sh "<command>" "<why>"   (runs the command on this computer: use docker exec ... for a device)
#        bash lab/faults/named.sh fixed <fault-no> "<symptom>" "<cause>" "<fix>" "<proof>"
#        bash lab/faults/named.sh done                  (stops the clock)
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
LOG=../step-08-troubleshoot-the-whole-network/evidence/timed-lab-log.md
T0=faults/.clock
now(){ date -u +%H:%M:%S; }
mins(){ [ -f "$T0" ] && echo "$(( ($(date +%s) - $(cat "$T0")) / 60 )) min" || echo "clock not started"; }
case "${1:-}" in
  start) date +%s > "$T0"; printf '# Timed lab log\n\nStarted %s UTC. Five faults, one hour, AI closed: the agent ran only the commands below, as named.\n\n' "$(date -u '+%Y-%m-%d %H:%M:%S')" > "$LOG"; echo "Clock started.";;
  done)  echo "" >> "$LOG"; echo "**Done** at $(now) UTC, after $(mins)." >> "$LOG"; rm -f "$T0"; echo "Clock stopped after $(mins 2>/dev/null)";;
  fixed) shift; printf '\n### Fault %s fixed at %s (%s)\n\n- Symptom: %s\n- Cause: %s\n- Fix: %s\n- Proof: %s\n\n' "$1" "$(now)" "$(mins)" "$2" "$3" "$4" "$5" >> "$LOG"; echo "Recorded.";;
  "") echo "usage: named.sh start | \"<command>\" \"<why>\" | fixed ... | done"; exit 1;;
  *) cmd=$1; why=${2:-}
     out=$(bash -c "$cmd" 2>&1); rc=$?
     { printf '\n**%s (%s)** `%s`\n\nWhy: %s\n\n```text\n' "$(now)" "$(mins)" "$cmd" "$why"
       printf '%s\n' "$out" | head -60; [ "$(printf '%s\n' "$out" | wc -l)" -gt 60 ] && echo "... (output cut at 60 lines)"
       printf '```\n'; } >> "$LOG"
     printf '%s\n' "$out"; exit $rc;;
esac
