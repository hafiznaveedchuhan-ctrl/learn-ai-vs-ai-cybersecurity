#!/usr/bin/env bash
# Step 13: every server's Lynis hardening index is higher after hardening than before (reports in the step's evidence/).
set -uo pipefail
E="${STEP_EVIDENCE:-$(dirname "$0")/../step-13-valmora-hq-start-map-harden/evidence}"
fail=0; n=0
for b in "$E"/lynis-*-before.dat; do
  [ -f "$b" ] || continue; s=$(basename "$b" | sed 's/^lynis-//; s/-before.dat$//'); a="$E/lynis-$s-after.dat"
  bi=$(grep -m1 '^hardening_index=' "$b" | cut -d= -f2); ai=$(grep -m1 '^hardening_index=' "$a" 2>/dev/null | cut -d= -f2)
  n=$((n+1))
  if [ -n "$ai" ] && [ "$ai" -gt "$bi" ]; then echo "ok    $s: $bi -> $ai"; else echo "FAIL  $s: $bi -> ${ai:-no after report}"; fail=1; fi
done
[ $n -gt 0 ] || { echo "FAIL: no Lynis reports in $E"; exit 1; }
[ $fail -eq 0 ] && echo "PASS: every server's Lynis score rose" || echo "FAILED"; exit $fail
