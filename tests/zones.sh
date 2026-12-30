#!/usr/bin/env bash
# Step 3: from one host in each HQ zone, try to reach one host in every other zone, and print a matrix.
# With no router between the VLANs yet, every cross-zone cell must say "blocked" (same-zone cells are "-").
# From step 6, once the router routes and filters between zones, each cell must match the zone policy instead.
# Usage: bash tests/zones.sh [file]   (also writes the matrix to the file, e.g. step-03-switching/evidence/zones.txt)
set -uo pipefail
# zone  host        address
ZONES=(
  "staff   hq-staff1  10.66.0.10"
  "servers dc1        10.66.0.40"
  "atm     hq-atm1    10.66.0.70"
  "guest   hq-guest1  10.66.0.100"
  "voice   hq-voice1  10.66.0.140"
  "mgmt    hq-admin   10.66.0.170"
)
out="${1:-}"
present=()
for z in "${ZONES[@]}"; do
  read -r zone host addr <<<"$z"
  docker inspect "clab-valmora-$host" >/dev/null 2>&1 && present+=("$z") || echo "(skipping $zone: clab-valmora-$host isn't running; servers need lab/up.sh --servers)" >&2
done
fail=0
{
  printf '%-8s' "from\\to"; for t in "${present[@]}"; do read -r tz _ _ <<<"$t"; printf '%-9s' "$tz"; done; echo
  for f in "${present[@]}"; do
    read -r fz fh _ <<<"$f"
    printf '%-8s' "$fz"
    for t in "${present[@]}"; do
      read -r tz _ ta <<<"$t"
      if [ "$fz" = "$tz" ]; then printf '%-9s' "-"; continue; fi
      if docker exec "clab-valmora-$fh" ping -c 2 -W 1 -q "$ta" >/dev/null 2>&1; then printf '%-9s' "REACHED"; fail=1
      else printf '%-9s' "blocked"; fi
    done
    echo
  done
  echo
  date -u +"tested %Y-%m-%d %H:%M UTC"
} | tee ${out:+"$out"}
[ "$fail" = 0 ] && echo "PASS: every cross-zone cell is blocked" || echo "FAIL: a zone reached another zone"
exit "$fail"
