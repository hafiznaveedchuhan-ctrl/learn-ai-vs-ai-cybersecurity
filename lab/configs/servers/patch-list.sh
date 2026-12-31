#!/usr/bin/env bash
# Step 13: which packages on each server have a security update waiting. The running lab is sealed, so this asks a
# throwaway copy of each server's image, started on your computer's normal network (never in the lab), and saves
# the list to the step's evidence/. Nothing in the lab is changed or patched.
#   bash lab/configs/servers/patch-list.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; LAB="$(cd "$HERE/../.." && pwd)"
EVIDENCE="${STEP_EVIDENCE:-$LAB/../step-13-valmora-hq-start-map-harden/evidence}"
IMG="${IMAGE_PREFIX:-valmora/}"; TAG="${IMAGE_TAG-:2027.03}"
mkdir -p "$EVIDENCE"
for s in ${SERVERS:-dc1 files mail web}; do
  out="$EVIDENCE/updates-$s.txt"
  if [ "$s" = web ]; then
    docker run --rm ${DOCKER_RUN_ARGS:-} --entrypoint sh "$IMG$s$TAG" -c 'apk update -q >/dev/null && apk list -u 2>/dev/null' > "$out"
  else
    docker run --rm ${DOCKER_RUN_ARGS:-} --entrypoint sh "$IMG$s$TAG" -c \
      'apt-get update -qq >/dev/null 2>&1 && apt list --upgradable 2>/dev/null | grep -- "-security" || true' > "$out"
  fi
  [ -s "$out" ] || echo "none waiting (checked $(date -u +%F))" > "$out"
  printf '  %-6s %s packages with an update waiting (%s)\n' "$s" "$(grep -vc "^none waiting" "$out" || true)" "$out"
done
