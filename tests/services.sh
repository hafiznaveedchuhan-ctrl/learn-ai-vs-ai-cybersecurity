#!/usr/bin/env bash
# Step 6: network services and the VPN. Needs the lab up (lab/up.sh); run it from the fork's top folder.
#   1. DHCP: each desktop got its address by DHCP (branch desktops through their router's relay)
#   2. DNS: a branch desktop resolves the bank's internal names, and nothing outside valmora.lab
#   3. PAT: inside hosts reach the lab's internet as 203.0.113.2 (the translation table shows it)
#   4. NTP: every router follows hq-rtr's clock, within a second
#   5. syslog: a message from every router arrives at the collector
#   6. SNMPv3: authPriv answers from the admin desktop; v2c and other zones get nothing
#   7. QoS: a voice packet leaves the branch marked EF (DSCP 46)
#   8. VPN: every tunnel is up, and the WAN carries only WireGuard's encrypted UDP
# Usage: bash tests/services.sh [evidence-dir]   (with a directory, also saves the captures and outputs there)
set -uo pipefail
EV="${1:-}"; [ -n "$EV" ] && mkdir -p "$EV"
pass=0; fail=0
ok()  { echo "PASS  $1"; pass=$((pass+1)); }
bad() { echo "FAIL  $1"; fail=$((fail+1)); }
X()   { docker exec "clab-valmora-$1" sh -c "$2"; }
save(){ [ -n "$EV" ] && cat > "$EV/$1" || cat >/dev/null; }
SECRETS=lab/secrets

# 1. DHCP
declare -A WANT=([hq-staff1]=10.66.0.10 [hq-guest1]=10.66.0.100 [hq-voice1]=10.66.0.140 [br1-staff1]=10.66.1.10 [br2-staff1]=10.66.2.10 [br3-staff1]=10.66.3.10)
for h in hq-staff1 hq-guest1 hq-voice1 br1-staff1 br2-staff1 br3-staff1; do
  a=$(X "$h" "ip -4 -o addr show eth1" 2>/dev/null)
  grep -q "${WANT[$h]}/27.*dynamic" <<<"$a" && ok "DHCP: $h has ${WANT[$h]} from a lease" || bad "DHCP: $h has no DHCP lease for ${WANT[$h]}"
done
# DORA through the relay, captured on br1-rtr's LAN and on hq-rtr's tunnel from br1
X br1-rtr "timeout 25 tcpdump -lni eth2 -vv udp port 67 or udp port 68 2>/dev/null" > /tmp/dora-lan.txt &
X hq-rtr  "timeout 25 tcpdump -lni wg1 -vv udp port 67 2>/dev/null" > /tmp/dora-relay.txt &
sleep 2; bash lab/configs/desktops/dhcp.sh br1-staff1 >/dev/null; wait
n=$(grep -cE "DHCP-Message.*(Discover|Offer|Request|ACK)" /tmp/dora-lan.txt)
for m in Discover Offer Request ACK; do grep -q "DHCP-Message.*$m" /tmp/dora-lan.txt || n=0; done
[ "$n" -ge 4 ] && ok "DHCP: DORA seen on br1's LAN (Discover, Offer, Request, ACK)" || bad "DHCP: DORA not complete on br1's LAN"
grep -q "10.66.1.1.67 > 10.66.0.33.67" /tmp/dora-relay.txt && ok "DHCP: br1-rtr relays to 10.66.0.33 (giaddr 10.66.1.1)" || bad "DHCP: no relayed request seen at HQ"
{ echo "# br1-rtr eth2 (the branch LAN)"; cat /tmp/dora-lan.txt; echo; echo "# hq-rtr wg1 (relayed, inside the tunnel)"; cat /tmp/dora-relay.txt; } | save dora.txt

# 2. DNS
r=$(X br1-staff1 "dig +short web.valmora.lab; dig +short files.valmora.lab; dig +short br1-staff1.valmora.lab")
[ "$(echo "$r" | tr '\n' ' ')" = "10.66.0.42 10.66.0.41 10.66.1.10 " ] && ok "DNS: web, files and br1-staff1 resolve from branch 1" || bad "DNS: internal names don't resolve ($r)"
o=$(X br1-staff1 "dig +time=2 +tries=1 example.com | grep -E 'status|SERVER'")
grep -q "REFUSED\|NXDOMAIN\|SERVFAIL" <<<"$o" && ok "DNS: names outside valmora.lab are not resolved (sealed lab)" || bad "DNS: an outside name resolved"
X br1-staff1 "dig web.valmora.lab" | save dns-lookup.txt

# 3. PAT
# Kali listens on 80 and 443 for a moment; a staff desktop and a guest hold a connection open while the table is read.
X kali "timeout 8 nc -lk -p 443 >/dev/null 2>&1 & timeout 8 nc -lk -p 80 >/dev/null 2>&1 &" >/dev/null 2>&1; sleep 1
X hq-staff1 "timeout 5 bash -c 'exec 3<>/dev/tcp/203.0.113.40/443; sleep 4'" >/dev/null 2>&1 &
X hq-guest1 "timeout 5 bash -c 'exec 3<>/dev/tcp/203.0.113.40/80; sleep 4'" >/dev/null 2>&1 &
sleep 2
t=$(X hq-rtr "conntrack -L -p tcp -d 203.0.113.40 2>/dev/null"); wait
grep -q "src=10.66.0.10 .*dst=203.0.113.40.*src=203.0.113.40 dst=203.0.113.2" <<<"$t" && ok "PAT: 10.66.0.10 leaves as 203.0.113.2" || bad "PAT: no translation for 10.66.0.10"
grep -q "src=10.66.0.100 .*src=203.0.113.40 dst=203.0.113.2" <<<"$t" && ok "PAT: the guest 10.66.0.100 shares the same address, told apart by port" || bad "PAT: no translation for the guest"
echo "$t" | save pat-translations.txt

# 4. NTP
sleep 1
for r in hq-rtr2 br1-rtr br2-rtr br3-rtr; do
  s=$(X "$r" "chronyc -n tracking" 2>/dev/null)
  off=$(awk '/^System time/ {print $4}' <<<"$s")
  grep -q "Reference ID.*(10.66.0.33)" <<<"$s" && awk -v o="$off" 'BEGIN{exit !(o<1.0)}' \
    && ok "NTP: $r follows 10.66.0.33, offset ${off}s" || bad "NTP: $r not following 10.66.0.33 (offset ${off:-?})"
  { echo "# $r"; echo "$s"; echo; } >> /tmp/ntp.txt
done
{ echo "# hq-rtr (the source)"; X hq-rtr "chronyc -n clients"; echo; cat /tmp/ntp.txt; } | save ntp.txt; rm -f /tmp/ntp.txt

# 5. syslog
tag="valmora-test-$(date +%s)"
for r in hq-rtr hq-rtr2 br1-rtr br2-rtr br3-rtr; do X "$r" "logger -p local0.notice '$tag from $r'"; done
sleep 3
for r in hq-rtr hq-rtr2 br1-rtr br2-rtr br3-rtr; do
  X radius "grep -h '$tag from $r' /var/log/valmora/$r.log" >/dev/null 2>&1 && ok "syslog: $r's message arrived" || bad "syslog: nothing from $r"
done
X radius "grep -h '$tag' /var/log/valmora/*.log" | save syslog-arrived.txt

# 6. SNMPv3
if [ -s "$SECRETS/snmp-auth.pw" ] && [ -s "$SECRETS/snmp-priv.pw" ]; then
  A=$(cat "$SECRETS/snmp-auth.pw"); P=$(cat "$SECRETS/snmp-priv.pw")
  snmp(){ docker exec "clab-valmora-$1" snmpget -v3 -l authPriv -u monitor -a SHA-256 -A "$A" -x AES -X "$P" -t 2 -r 0 -Ov "$2" 1.3.6.1.2.1.1.5.0 2>&1 | tail -1; }
  for ip in 10.66.0.33 10.66.0.3 10.66.1.1 10.66.2.1 10.66.3.1; do
    v=$(snmp hq-admin "$ip"); grep -q STRING <<<"$v" && ok "SNMPv3: $ip answers the admin desktop ($v)" || bad "SNMPv3: $ip doesn't answer ($v)"
    echo "$ip $v" >> /tmp/snmp.txt
  done
  v=$(docker exec clab-valmora-hq-admin snmpget -v2c -c public -t 1 -r 0 10.66.1.1 1.3.6.1.2.1.1.5.0 2>&1 | tail -1)
  grep -q "Timeout" <<<"$v" && ok "SNMPv3: v2c with community 'public' gets no answer" || bad "SNMPv3: v2c answered ($v)"
  v=$(snmp br1-staff1 10.66.1.1); grep -q "Timeout" <<<"$v" && ok "SNMPv3: a staff desktop gets no answer, even with the right user" || bad "SNMPv3: staff got an answer"
  { cat /tmp/snmp.txt; echo "v2c public: $(docker exec clab-valmora-hq-admin snmpget -v2c -c public -t 1 -r 0 10.66.1.1 1.3.6.1.2.1.1.5.0 2>&1 | tail -1)"; } | save snmp.txt; rm -f /tmp/snmp.txt
else bad "SNMPv3: lab/secrets/snmp-*.pw missing (run lab/up.sh)"; fi

# 7. QoS marking: a softphone's RTP from branch 1, seen inside the tunnel at HQ
X hq-rtr "timeout 6 tcpdump -lni wg1 -v -c 1 udp dst port 20000 2>/dev/null" > /tmp/ef.txt &
sleep 2; X br1-staff1 "bash -c 'echo voice > /dev/udp/10.66.0.140/20000'" 2>/dev/null; wait
grep -q "tos 0xb8" /tmp/ef.txt && ok "QoS: branch 1's RTP arrives marked EF (tos 0xb8 = DSCP 46)" || bad "QoS: RTP not marked EF ($(head -1 /tmp/ef.txt))"
X hq-rtr "timeout 6 tcpdump -lni wg1 -v -c 1 tcp dst port 443 2>/dev/null" > /tmp/af31.txt &
sleep 2; X br1-staff1 "timeout 2 bash -c '</dev/tcp/10.66.0.42/443'" >/dev/null 2>&1; wait
grep -q "tos 0x68" /tmp/af31.txt && ok "QoS: the banking app (HTTPS to web) is marked AF31 (tos 0x68 = DSCP 26)" || bad "QoS: banking app not marked AF31"
cat /tmp/ef.txt /tmp/af31.txt | save qos-marked-packets.txt

# 8. VPN
for t in 1 2 3; do
  h=$(X hq-rtr "wg show wg$t latest-handshakes" | awk '{print $2}'); now=$(date +%s)
  [ -n "$h" ] && [ "$h" -gt 0 ] && [ $((now - h)) -lt 180 ] && ok "VPN: tunnel wg$t has a recent handshake" || bad "VPN: tunnel wg$t has no handshake"
done
r=$(X hq-rtr "vtysh -c 'show ip route 10.66.1.0/24'")
grep -qE "10.66.251.2, via wg1|via 10.66.251.2, wg1" <<<"$r" && ok "VPN: HQ reaches branch 1 through the tunnel" || bad "VPN: branch 1 is not routed through the tunnel"
# Before: a packet sent across the WAN link itself, outside the tunnel (how all branch traffic crossed it until step 6).
# Its contents are readable by anyone on the link.
X hq-rtr "timeout 5 tcpdump -lni eth2 -c 2 -X icmp 2>/dev/null" > /tmp/wan-before.txt &
sleep 1; X hq-rtr "ping -c1 -W1 -p 56414c4d4f5241 10.66.250.2" >/dev/null 2>&1; wait
grep -q "VALMORA\|5641 4c4d 4f52 41" /tmp/wan-before.txt && ok "VPN: without the tunnel, a WAN packet's contents are readable (the 'before' capture)" || bad "VPN: no plain packet captured for the 'before' picture"
{ echo "# hq-rtr eth2, a ping sent on the WAN link itself, outside the tunnel: the payload (VALMORA) is readable"; cat /tmp/wan-before.txt; } | save wan-before.txt
# After: the WAN link between hq-rtr and br1-rtr while staff traffic, pings and DNS cross it inside the tunnel
X hq-rtr "timeout 8 tcpdump -lni eth2 -c 40 2>/dev/null" > /tmp/wan.txt &
sleep 1
X br1-staff1 "ping -c3 -W1 10.66.0.10; timeout 2 bash -c '</dev/tcp/10.66.0.42/443'; dig +short web.valmora.lab" >/dev/null 2>&1; wait
lines=$(grep -c " IP " /tmp/wan.txt); other=$(grep " IP " /tmp/wan.txt | grep -vcE "\.5182[0-9]+ > .*\.5182[0-9]+: UDP")
[ "$lines" -gt 0 ] && [ "$other" -eq 0 ] && ok "VPN: the WAN carried $lines packets, all WireGuard UDP (no plain packets)" || bad "VPN: $other of $lines WAN packets were not WireGuard"
{ echo "# hq-rtr eth2 while br1-staff1 pings HQ, opens HTTPS to web and looks up a name: only WireGuard UDP 51820/51821"; cat /tmp/wan.txt; } | save wan-after.txt
rm -f /tmp/dora-*.txt /tmp/ef.txt /tmp/af31.txt /tmp/wan.txt /tmp/wan-before.txt
echo; echo "pass $pass, fail $fail"
[ "$fail" -eq 0 ]
