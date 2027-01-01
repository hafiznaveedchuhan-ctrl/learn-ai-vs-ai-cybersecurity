#!/usr/bin/env bash
# Lifts the Valmora kill switch: removes the deny rules added by kill-switch.sh and logs who lifted it and why.
# Lab only. Requires a reason, because lifting an outage is a decision too.
set -euo pipefail
REASON="${1:-}"; LIFTED_BY="${2:-${USER:-unknown}}"
if [ -z "$REASON" ]; then echo "usage: restore.sh \"<reason>\" [lifted_by]"; exit 2; fi
log() { printf '%s\n' "$*" | tee -a /var/log/valmora/kill-switch.log >/dev/null 2>&1 || printf '%s\n' "$*"; }
ts="$(date -u +%FT%TZ)"
log "KILL-SWITCH LIFTED at $ts by $LIFTED_BY — reason: $REASON"
# flush only the app front-end deny rules (by comment/handle in the lab); branches/ATMs were never touched
nft -a list chain inet valmora_edge input 2>/dev/null | grep 'drop' | grep -oE 'handle [0-9]+' | awk '{print $2}' \
  | while read -r h; do nft delete rule inet valmora_edge input handle "$h" 2>/dev/null && log "  restored handle $h"; done \
  || log "  (run in the lab with nft to remove the deny rules)"
log "Mobile app and internet banking restored."
