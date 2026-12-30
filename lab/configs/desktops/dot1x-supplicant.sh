#!/bin/sh
# A staff desktop signs in with 802.1X (PEAP with MSCHAPv2 inside), step 4.
# lab/up.sh copies this script and the RADIUS server's CA certificate into the desktop, and pipes the
# synthetic account in on stdin ("<user> <password>"), so no password is written in lab/configs/ or in git.
set -eu
read -r USER PASS
[ -n "$USER" ] && [ -n "$PASS" ] || { echo "dot1x-supplicant.sh: no account on stdin" >&2; exit 1; }
umask 077
cat > /run/wpa-eth1.conf <<CONF
ctrl_interface=/run/wpa_supplicant
ap_scan=0
network={
  key_mgmt=IEEE8021X
  eap=PEAP
  identity="$USER"
  password="$PASS"
  ca_cert="/usr/local/share/valmora-radius-ca.pem"
  phase2="auth=MSCHAPV2"
  eapol_flags=0
}
CONF
for p in /proc/[0-9]*; do [ "$(cat "$p/comm" 2>/dev/null)" = wpa_supplicant ] && kill "${p#/proc/}" 2>/dev/null; done
sleep 1
wpa_supplicant -B -D wired -i eth1 -c /run/wpa-eth1.conf -f /run/wpa-eth1.log
echo "$(hostname): 802.1X supplicant started for $USER"
