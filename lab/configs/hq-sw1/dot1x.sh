#!/bin/sh
# 802.1X on hq-sw1's staff access ports (step 4). Usage: dot1x.sh PORT...   (shared secret on stdin, piped by lab/up.sh)
# hostapd's wired authenticator asks the RADIUS server (radius, 10.66.0.171) about each device that signs in.
# Design call (step 04): a device that fails, or never signs in, gets NO network on that port (no quarantine VLAN).
# Until a device signs in, the port passes only EAPOL (the sign-in frames); a signed-in device is added to the
# "authorized" set by dot1x-event.sh, and removed again when it signs off or is refused.
# IOS form: ios/access.txt (aaa new-model, radius server, dot1x system-auth-control, authentication port-control auto).
set -eu
[ $# -gt 0 ] || { echo "usage: dot1x.sh PORT..." >&2; exit 1; }
read -r SECRET
[ -n "$SECRET" ] || { echo "dot1x.sh: no shared secret on stdin" >&2; exit 1; }
RADIUS=10.66.0.171
OWN=$(ip -4 -o addr show dev mgmt 2>/dev/null | awk '{print $4}' | cut -d/ -f1)
[ -n "$OWN" ] || { echo "dot1x.sh: the switch has no management address (mgmt) yet" >&2; exit 1; }
PORTS=$(echo "$@" | sed 's/ /, /g')

# The gate: EAPOL always passes, signed-in devices pass, everything else from these ports is dropped.
nft -f - <<NFT
table bridge dot1x
delete table bridge dot1x
table bridge dot1x {
  set authorized { type ifname . ether_addr; }
  chain gate {
    type filter hook prerouting priority -200; policy accept;
    iifname { $PORTS } ether type 0x888e accept
    iifname . ether saddr @authorized accept
    iifname { $PORTS } counter log prefix "DOT1X-BLOCK " drop
  }
}
NFT

mkdir -p /run/hostapd
# The event handler must be executable for hostapd_cli; a copy in /run keeps that true whatever the checkout's file modes.
install -m 0755 /etc/switch/dot1x-event.sh /run/hostapd/dot1x-event.sh
for p in "$@"; do
  [ -e "/sys/class/net/$p" ] || continue
  conf="/run/hostapd/$p.conf"
  umask 077
  cat > "$conf" <<CONF
interface=$p
driver=wired
ieee8021x=1
use_pae_group_addr=1
eap_reauth_period=3600
auth_server_addr=$RADIUS
auth_server_port=1812
auth_server_shared_secret=$SECRET
own_ip_addr=$OWN
ctrl_interface=/run/hostapd
logger_syslog=-1
logger_syslog_level=1
logger_stdout=-1
logger_stdout_level=1
CONF
  # Restart this port's authenticator and its event watcher.
  for pid in $(ps -o pid,args | awk -v c="$conf" -v p="$p" '$0 ~ c || ($0 ~ "hostapd_cli" && $0 ~ "-i "p" ") {print $1}'); do kill "$pid" 2>/dev/null || true; done
  rm -f "/run/hostapd/$p"
  hostapd -B -P "/run/hostapd/$p.pid" -f "/run/hostapd/$p.log" "$conf"
  sleep 1
  hostapd_cli -p /run/hostapd -i "$p" -a /run/hostapd/dot1x-event.sh -B
done
echo "$(hostname): 802.1X on $*, RADIUS $RADIUS, unsigned devices blocked"
