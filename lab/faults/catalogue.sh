# Step 8: the fault catalogue for the timed lab. Sourced by plant.sh, restore.sh and selftest.sh.
# Three faults per CCNA domain; plant.sh picks one per domain. Each fault is five things:
#   <id>_info    one line: domain|device|what is broken (this line is for planted.md, never for the learner)
#   <id>_plant   breaks it          <id>_undo   puts it back exactly as lab/configs/ has it
#   <id>_broken  exits 0 while the fault is in place (so plant.sh and selftest.sh can prove it took effect)
# Every change is made at run time only: nothing here edits lab/configs/, so lab/down.sh + up.sh also clears it.
# Device names are containerlab's (clab-valmora-<node>). Run from lab/.
R(){ docker exec "clab-valmora-$1" sh -c "$2"; }               # run on a device
V(){ d=$1; shift; docker exec "clab-valmora-$d" vtysh "$@" >/dev/null; }   # FRR change: V br1-rtr -c 'conf t' -c ...
# has PATTERN: like grep -q, but reads all its input, so a pipe never fails on SIGPIPE under "set -o pipefail".
has(){ grep "$@" >/dev/null; }

# ---------- Domain 1: network infrastructure and connectivity ----------
d1a_info(){ echo "1|br2-rtr|eth2 (branch 2 staff gateway) has mask /29 instead of /27: the desktop at .10 is outside the router's subnet"; }
d1a_plant(){ V br2-rtr -c 'conf t' -c 'interface eth2' -c 'no ip address 10.66.2.1/27' -c 'ip address 10.66.2.1/29'; }
d1a_undo(){  V br2-rtr -c 'conf t' -c 'interface eth2' -c 'no ip address 10.66.2.1/29' -c 'ip address 10.66.2.1/27'; }
d1a_broken(){ R br2-rtr "ip -4 -o addr show eth2" | has '10.66.2.1/29'; }

d1b_info(){ echo "1|br3-rtr|wg0 MTU lowered to 1300 (HQ's wg3 is 1420): the OSPF neighbour stays stuck in ExStart, traffic falls back to the backup link"; }
d1b_plant(){ R br3-rtr "ip link set wg0 mtu 1300"; }
d1b_undo(){  R br3-rtr "ip link set wg0 mtu 1420"; }
d1b_broken(){ R br3-rtr "ip -o link show wg0" | has 'mtu 1300'; }

d1c_info(){ echo "1|br1-rtr|eth2 (branch 1 staff LAN) is administratively down: the desktop has no gateway"; }
d1c_plant(){ R br1-rtr "ip link set eth2 down"; }
d1c_undo(){  R br1-rtr "ip link set eth2 up"; }
d1c_broken(){ R br1-rtr "ip -o link show eth2" | has 'state DOWN'; }

# ---------- Domain 2: switching and network access (hq-sw1, hq-sw2: Linux bridges with VLAN filtering) ----------
d2a_info(){ echo "2|hq-sw1|eth3 (hq-staff1's access port) moved from VLAN 10 to VLAN 20: the staff desktop lands in the servers zone"; }
d2a_plant(){ R hq-sw1 "bridge vlan del dev eth3 vid 10; bridge vlan add dev eth3 vid 20 pvid untagged"; }
d2a_undo(){  R hq-sw1 "bridge vlan del dev eth3 vid 20; bridge vlan add dev eth3 vid 10 pvid untagged"; }
d2a_broken(){ R hq-sw1 "bridge vlan show dev eth3" | has '20 PVID'; }

d2b_info(){ echo "2|hq-sw2|bond0 (trunk to hq-sw1) no longer carries VLAN 40: the guest desktop loses its gateway and DHCP"; }
d2b_plant(){ R hq-sw2 "bridge vlan del dev bond0 vid 40"; }
d2b_undo(){  R hq-sw2 "bridge vlan add dev bond0 vid 40"; }
d2b_broken(){ ! R hq-sw2 "bridge vlan show dev bond0" | has -w 40; }

d2c_info(){ echo "2|hq-sw2|eth3 (hq-atm1's access port) is shut down, as BPDU guard does when a switch is plugged in: the ATM is offline"; }
d2c_plant(){ R hq-sw2 "ip link set eth3 down"; }
d2c_undo(){  R hq-sw2 "ip link set eth3 up"; }
d2c_broken(){ R hq-sw2 "ip -o link show eth3" | has 'state DOWN'; }

# ---------- Domain 3: IP routing ----------
d3a_info(){ echo "3|br1-rtr|wg0 OSPF hello-interval 2 (HQ uses 1): no adjacency over the tunnel, branch 1 runs over its backup link"; }
d3a_plant(){ V br1-rtr -c 'conf t' -c 'interface wg0' -c 'ip ospf hello-interval 2'; }
d3a_undo(){  V br1-rtr -c 'conf t' -c 'interface wg0' -c 'ip ospf hello-interval 1'; }
d3a_broken(){ R br1-rtr "vtysh -c 'show running-config'" | has 'hello-interval 2'; }

d3b_info(){ echo "3|br3-rtr|'redistribute static' removed from router ospf: branch 3's 10.66.3.0/24 summary disappears from every other router"; }
d3b_plant(){ V br3-rtr -c 'conf t' -c 'router ospf' -c 'no redistribute static'; }
d3b_undo(){  V br3-rtr -c 'conf t' -c 'router ospf' -c 'redistribute static metric 1 metric-type 1'; }
d3b_broken(){ ! R br3-rtr "vtysh -c 'show running-config'" | has 'redistribute static'; }

d3c_info(){ echo "3|hq-rtr|the default route to the edge (0.0.0.0/0 via 203.0.113.1) is gone: nothing reaches the internet, and the branches lose their default too"; }
d3c_plant(){ V hq-rtr -c 'conf t' -c 'no ip route 0.0.0.0/0 203.0.113.1'; }
d3c_undo(){  V hq-rtr -c 'conf t' -c 'ip route 0.0.0.0/0 203.0.113.1'; }
d3c_broken(){ ! R hq-rtr "vtysh -c 'show running-config'" | has '^ip route 0.0.0.0/0 203.0.113.1'; }

# ---------- Domain 4: network services and security ----------
d4a_info(){ echo "4|br2-rtr|the DHCP relay (dnsmasq --dhcp-relay) is stopped: branch 2 desktops get no address on renewal"; }
d4a_plant(){ R br2-rtr "pkill -x dnsmasq; sleep 0.5"; }
d4a_undo(){  R br2-rtr "dnsmasq --port=0 --dhcp-relay=10.66.2.1,10.66.0.33 --log-dhcp --log-facility=/var/log/dnsmasq.log"; }
d4a_broken(){ ! R br2-rtr "pgrep -x dnsmasq" >/dev/null; }

d4b_info(){ echo "4|hq-rtr|a DNS drop rule (tcp/udp port 53) inserted at the top of the input chain: nobody inside can resolve names (DNS), though ping by address works"; }
d4b_plant(){ R hq-rtr "nft insert rule inet valmora input meta l4proto '{ tcp, udp }' th dport 53 counter drop comment step8-fault"; }
d4b_undo(){  R hq-rtr 'for h in $(nft -a list chain inet valmora input | sed -n "s/.*step8-fault.*# handle \([0-9]*\)/\1/p"); do nft delete rule inet valmora input handle $h; done'; }
d4b_broken(){ R hq-rtr "nft list chain inet valmora input" | has step8-fault; }

d4c_info(){ echo "4|hq-rtr|PAT (snat to 203.0.113.2 on eth5) removed from the nat table: inside hosts reach the edge with private source addresses and get no answer"; }
d4c_plant(){ R hq-rtr "nft list chain ip nat postrouting > /tmp/step8-nat.saved; nft flush chain ip nat postrouting"; }
d4c_undo(){  R hq-rtr "nft flush chain ip nat postrouting; nft -f /etc/frr/nftables.nft"; }
d4c_broken(){ ! R hq-rtr "nft list chain ip nat postrouting" | has -E 'masquerade|snat'; }

# ---------- Domain 5: operations and management ----------
d5a_info(){ echo "5|br1-rtr|chrony points at 10.66.0.34 (nothing there) instead of hq-rtr 10.66.0.33: branch 1's clock is unsynchronised and its log times drift"; }
d5a_plant(){ R br1-rtr "sed -i 's/^server 10.66.0.33 /server 10.66.0.34 /' /etc/chrony/chrony.conf; pkill -x chronyd; sleep 0.5; chronyd -x -f /etc/chrony/chrony.conf"; }
d5a_undo(){  R br1-rtr "sed -i 's/^server 10.66.0.34 /server 10.66.0.33 /' /etc/chrony/chrony.conf; pkill -x chronyd; sleep 0.5; chronyd -x -f /etc/chrony/chrony.conf"; }
d5a_broken(){ R br1-rtr "grep -q '^server 10.66.0.34 ' /etc/chrony/chrony.conf"; }

d5b_info(){ echo "5|br2-rtr|rsyslogd is stopped: branch 2's logs (OSPF changes, logins) no longer reach the collector on 10.66.0.171"; }
d5b_plant(){ R br2-rtr "pkill -x rsyslogd; sleep 0.5"; }
d5b_undo(){  R br2-rtr "rsyslogd -f /etc/rsyslog.conf < /dev/null"; }
d5b_broken(){ ! R br2-rtr "pgrep -x rsyslogd" >/dev/null; }

d5c_info(){ echo "5|br3-rtr|sshd is stopped: the admin desktop can't manage branch 3 (ping still works)"; }
d5c_plant(){ R br3-rtr "pkill -x sshd; sleep 0.5"; }
d5c_undo(){  R br3-rtr "/usr/sbin/sshd"; }
d5c_broken(){ ! R br3-rtr "pgrep -x sshd" >/dev/null; }

FAULTS_1="d1a d1b d1c"; FAULTS_2="d2a d2b d2c"; FAULTS_3="d3a d3b d3c"; FAULTS_4="d4a d4b d4c"; FAULTS_5="d5a d5b d5c"
