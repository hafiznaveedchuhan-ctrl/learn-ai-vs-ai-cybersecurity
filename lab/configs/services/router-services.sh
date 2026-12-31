#!/bin/sh
# Step 6: the network services every Valmora router runs, started by lab/up.sh after FRR is up.
#   NTP (chrony), syslog (rsyslog), SNMPv3 (net-snmp, authPriv only), DHCP/DNS (dnsmasq: server on hq-rtr, relay on
#   the branches), the access lists and PAT (nftables.nft) and QoS (qos.sh) from this router's own folder, /etc/frr.
# lab/up.sh pipes in, on stdin: line 1 the SNMPv3 auth password, line 2 the SNMPv3 privacy (encryption) password,
# both generated once into lab/secrets/ (git-ignored), so neither is ever in lab/configs/ or in git.
# Usage (inside the router): sh /usr/local/sbin/router-services.sh <role> [relay-address]
#   role: hq (hq-rtr: DHCP/DNS/NTP server), hq2 (hq-rtr2), branch (DHCP relay from relay-address), edge
# IOS form: ios/services.txt
set -eu
ROLE="${1:?role: hq, hq2, branch or edge}"
RELAY_FROM="${2:-}"
NTP_SERVER=10.66.0.33      # hq-rtr on the servers VLAN: the one time source (sealed lab, so no outside source)
SYSLOG_SERVER=10.66.0.171  # the collector on the management VLAN (rsyslog on the radius server, see lab/configs/syslog)
CONF=/etc/frr
HOST=$(hostname)
# Read the SNMPv3 passwords first, before any daemon starts and could take stdin.
AUTHPW=""; PRIVPW=""
if [ "$ROLE" != edge ]; then read -r AUTHPW || true; read -r PRIVPW || true; fi

# Stop a daemon and wait until it has gone, so the new one can start cleanly.
stop(){ pkill -x "$1" 2>/dev/null || true; i=0; while pgrep -x "$1" >/dev/null 2>&1 && [ $i -lt 50 ]; do sleep 0.1; i=$((i+1)); done; }

# ---------- hardening: what runs and what doesn't ----------
# Only sshd (management, step 1), FRR, and the services below. No Telnet, no HTTP server, no SNMP v1/v2c.
for d in telnetd httpd lighttpd; do pkill -x "$d" 2>/dev/null || true; done

# ---------- NTP ----------
mkdir -p /var/lib/chrony /run/chrony
if [ "$ROLE" = hq ]; then
  cat > /etc/chrony/chrony.conf <<CONF
# hq-rtr: the lab's time source. Sealed lab, so it serves its own clock at stratum 8 (in a real bank: two or more
# outside sources, or a GPS clock). Only Valmora's own addresses may ask.
local stratum 8
allow 10.66.0.0/16
bindaddress 10.66.0.33
driftfile /var/lib/chrony/drift
makestep 1.0 3
CONF
else
  cat > /etc/chrony/chrony.conf <<CONF
# $HOST: one time source for every device, so log times can be compared across the bank.
server $NTP_SERVER iburst minpoll 4 maxpoll 6
driftfile /var/lib/chrony/drift
makestep 1.0 3
CONF
fi
[ "$ROLE" = edge ] && rm -f /etc/chrony/chrony.conf   # the edge is "the internet": not Valmora's, no Valmora time
stop chronyd
# -x: measure and report the offset, but don't step the clock (containers share the computer's clock).
[ -f /etc/chrony/chrony.conf ] && chronyd -x -f /etc/chrony/chrony.conf < /dev/null

# ---------- syslog ----------
if [ "$ROLE" != edge ]; then
  cat > /etc/rsyslog.conf <<CONF
# $HOST: send logs of severity 6 (informational) and more serious (0 to 6) to the collector; keep nothing debug-level.
# 6 includes interface up/down (3 and 5), OSPF neighbour changes and logins (5, 6); 7 (debugging) floods the link.
module(load="imuxsock")
global(workDirectory="/var/lib/rsyslog")
template(name="ValmoraFwd" type="string" string="<%PRI%>1 %TIMESTAMP:::date-rfc3339% %HOSTNAME% %APP-NAME% %PROCID% - - %msg%\n")
*.info action(type="omfwd" target="$SYSLOG_SERVER" port="514" protocol="udp" template="ValmoraFwd"
              queue.type="LinkedList" queue.size="10000" action.resumeRetryCount="-1")
*.info /var/log/messages
CONF
  mkdir -p /var/lib/rsyslog
  stop rsyslogd
  rsyslogd -f /etc/rsyslog.conf < /dev/null
fi

# ---------- SNMPv3 (authPriv only) ----------
if [ "$ROLE" != edge ]; then
  if [ -n "$AUTHPW" ] && [ -n "$PRIVPW" ]; then
    stop snmpd
    mkdir -p /etc/snmp
    umask 077
    # The user, with SHA-256 authentication and AES-128 encryption, in a root-only file that snmpd reads once at
    # start-up and that is deleted straight after, so the passwords don't stay on disk.
    echo "createUser monitor SHA-256 \"$AUTHPW\" AES \"$PRIVPW\"" > /etc/snmp/users.conf
    cat > /etc/snmp/snmpd.conf <<CONF
# $HOST: SNMPv3 only. No community strings, so v1 and v2c get no answer.
agentaddress udp:161
rouser -s usm monitor priv
sysLocation Valmora Bank, $HOST
sysContact noc@valmora.lab
sysServices 6
CONF
    umask 022
    # -C: read only these files (no defaults that could add a community string).
    snmpd -C -c /etc/snmp/snmpd.conf,/etc/snmp/users.conf -Lsd < /dev/null || echo "$HOST: snmpd did not start" >&2
    sleep 1; rm -f /etc/snmp/users.conf
  else
    echo "$HOST: no SNMPv3 passwords on stdin, snmpd not started" >&2
  fi
fi

# ---------- DHCP and DNS ----------
stop dnsmasq
case "$ROLE" in
  hq)     dnsmasq -C "$CONF/dnsmasq.conf" ;;
  branch) # DHCP relay only (IOS: ip helper-address 10.66.0.33 on the LAN interface). --port=0: no DNS here.
          dnsmasq --port=0 --dhcp-relay="$RELAY_FROM,10.66.0.33" --log-dhcp --log-facility=/var/log/dnsmasq.log ;;
esac

# ---------- access lists, PAT and QoS marking, then queues ----------
[ -f "$CONF/nftables.nft" ] && nft -f "$CONF/nftables.nft"
[ -f "$CONF/qos.sh" ] && sh "$CONF/qos.sh"
echo "$HOST: services started ($ROLE)"
