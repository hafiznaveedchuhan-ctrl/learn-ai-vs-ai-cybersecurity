#!/usr/bin/env bash
# Step 13: map, harden and audit Valmora HQ's servers. Run from the fork's root or anywhere; needs lab/up.sh --servers.
#   bash lab/configs/servers/apply.sh lynis before|after   Lynis on each server, reports to the step's evidence/
#   bash lab/configs/servers/apply.sh fix-default          F-13-01: the files admin's default password replaced (secret in lab/secrets/)
#   bash lab/configs/servers/apply.sh harden               the design call's three changes, SSH key-only, no root, admin MFA
#   bash lab/configs/servers/apply.sh accounts             who has admin rights, on each server and in the directory
#   bash lab/configs/servers/apply.sh code                 a one-time code for the synthetic admin (prints the code only)
# Every secret is generated once into lab/secrets/ (git-ignored) and piped in on stdin; none is printed or written here.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; LAB="$(cd "$HERE/../.." && pwd)"; SECRETS="$LAB/secrets"
PREFIX="${LAB_PREFIX:-clab-valmora-}"
EVIDENCE="${STEP_EVIDENCE:-$LAB/../step-13-valmora-hq-start-map-harden/evidence}"
SERVERS="${SERVERS:-dc1 files mail web}"          # juice stays as it is: it is deliberately insecure, and step 15 uses it
ADMIN="${VALMORA_ADMIN:-vadmin}"                   # the synthetic admin (a made-up person's admin account)
ADMIN_FROM="${ADMIN_FROM:-hq-admin}"               # the admin desktop that holds the key
mkdir -p "$SECRETS" "$EVIDENCE"
ex() { docker exec -i "$PREFIX$1" "${@:2}"; }
# run <server> <script> [args]: runs one of this folder's scripts inside a server, with stdin kept free for secrets and data.
run() { local c="$1" f="$2"; shift 2; docker exec -i "$PREFIX$c" sh -c "$(cat "$HERE/$f")" "$f" "$@"; }

secrets() {
  if [ ! -s "$SECRETS/server-admin-ed25519" ]; then
    if command -v ssh-keygen >/dev/null; then
      (umask 077; ssh-keygen -q -t ed25519 -N '' -C "$ADMIN@valmora.lab" -f "$SECRETS/server-admin-ed25519")
    else   # no ssh-keygen on this computer: make the key in the admin desktop and move it out
      ex "$ADMIN_FROM" sh -c "umask 077; rm -f /tmp/vk /tmp/vk.pub; ssh-keygen -q -t ed25519 -N '' -C '$ADMIN@valmora.lab' -f /tmp/vk"
      (umask 077; docker cp "$PREFIX$ADMIN_FROM:/tmp/vk" "$SECRETS/server-admin-ed25519"; docker cp "$PREFIX$ADMIN_FROM:/tmp/vk.pub" "$SECRETS/server-admin-ed25519.pub")
      ex "$ADMIN_FROM" rm -f /tmp/vk /tmp/vk.pub
    fi
  fi
  [ -s "$SECRETS/server-admin.totp" ] || (umask 077; openssl rand -hex 20 > "$SECRETS/server-admin.totp")
  [ -s "$SECRETS/files-admin.pw" ] || (umask 077; openssl rand -base64 30 | tr -d '\n/+=' | cut -c1-28 > "$SECRETS/files-admin.pw")
}

case "${1:-}" in
  lynis)
    when="${2:?before or after}"
    for s in $SERVERS; do
      run "$s" lynis.sh </dev/null > "$EVIDENCE/lynis-$s-$when.dat"
      printf '  %-6s %-6s hardening index %s\n' "$s" "$when" "$(grep -m1 '^hardening_index=' "$EVIDENCE/lynis-$s-$when.dat" | cut -d= -f2)"
    done ;;
  fix-default)
    secrets
    { cat "$SECRETS/files-admin.pw"; echo; } | run files files-admin.sh ;;
  harden)
    secrets
    for s in $SERVERS; do
      grep -E "^$s[[:space:]]" "$HERE/ports.conf" | ex "$s" sh -c 'cat > /tmp/valmora-ports.conf'
      run "$s" harden.sh "$s" </dev/null
      if ex "$s" test -x /usr/sbin/sshd; then
        { cat "$SECRETS/server-admin-ed25519.pub"; cat "$SECRETS/server-admin.totp"; } | run "$s" admin-mfa.sh "$ADMIN"
      fi
    done
    # The admin desktop gets the key (inside the sealed lab only), so admins sign in from there.
    if docker inspect "$PREFIX$ADMIN_FROM" >/dev/null 2>&1; then
      ex "$ADMIN_FROM" sh -c 'umask 077; mkdir -p /root/.ssh; cat > /root/.ssh/valmora-admin' < "$SECRETS/server-admin-ed25519"
    fi ;;
  accounts)
    for s in $SERVERS; do run "$s" accounts.sh </dev/null; done ;;
  code)
    # TOTP from the secret; needs oathtool on your computer, or runs it in the admin desktop.
    if command -v oathtool >/dev/null; then oathtool --totp "$(cat "$SECRETS/server-admin.totp")"
    else ex "$ADMIN_FROM" sh -c 'read -r k; oathtool --totp "$k"' < "$SECRETS/server-admin.totp"; fi ;;
  *) sed -n '2,8p' "$0"; exit 1 ;;
esac
