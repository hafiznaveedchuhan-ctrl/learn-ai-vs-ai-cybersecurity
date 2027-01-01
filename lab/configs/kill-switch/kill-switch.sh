#!/usr/bin/env bash
# Valmora kill switch (step 32, design call 2). Turns OFF the mobile app and internet banking at the lab edge,
# while branches and ATMs keep working. Reversible with restore.sh. Lab only; never run outside the sealed lab.
#
# It does NOT delete anything: it adds deny rules for the public app front-ends and leaves the branch/ATM paths
# untouched, then records who pressed it and why for the incident timeline.
set -euo pipefail

REASON="${1:-}"; PRESSED_BY="${2:-${USER:-unknown}}"
if [ -z "$REASON" ]; then echo "usage: kill-switch.sh \"<reason>\" [pressed_by]"; exit 2; fi

# Customer-facing front-ends to take down (lab hostnames/ports). Branches and ATMs are NOT in this list.
APP_TARGETS=(
  "app.valmora.lab:443"        # mobile app API
  "online.valmora.lab:443"     # internet banking web
)
# Left running on purpose:
#   branch-core.valmora.lab  (teller systems)   atm-switch.valmora.lab  (ATM network)

log() { printf '%s\n' "$*" | tee -a /var/log/valmora/kill-switch.log >/dev/null 2>&1 || printf '%s\n' "$*"; }

ts="$(date -u +%FT%TZ)"
log "KILL-SWITCH PRESSED at $ts by $PRESSED_BY — reason: $REASON"
for t in "${APP_TARGETS[@]}"; do
  host="${t%%:*}"; port="${t##*:}"
  # add a deny at the edge firewall for this front-end (nft in the lab; reversible)
  nft add rule inet valmora_edge input ip daddr "@${host}" tcp dport "$port" drop 2>/dev/null \
    && log "  OFF: $host:$port" \
    || log "  (would drop $host:$port — run in the lab with nft)"
done
log "Branches and ATMs left running: branch-core.valmora.lab, atm-switch.valmora.lab"
log "Re-confirm this outage at +60 min, or lift with restore.sh"
