#!/bin/sh
# hq-rtr's interfaces that FRR can't create itself (step 5). Run by lab/up.sh after the lab starts.
#   eth1 is the trunk to hq-sw1: one VLAN sub-interface per zone this router is the gateway for
#   (staff 10, servers 20, ATMs 30, guests 40, voice 50, management 60; 30 to 50 since step 6, with the access lists).
#   vrrp4-10 is the virtual gateway 10.66.0.1 for the staff VLAN: FRR's vrrpd brings it up only while this
#   router is the VRRP master, with the standard virtual MAC 00:00:5e:00:01:0a (VRID 10).
# Addresses, OSPF and VRRP settings are in frr.conf. IOS form: ios/routing.txt (interface Gi0/1.10, vrrp 10 ...).
set -eu
TRUNK=${TRUNK:-eth1}
for v in 10 20 30 40 50 60; do
  ip link show "$TRUNK.$v" >/dev/null 2>&1 || ip link add link "$TRUNK" name "$TRUNK.$v" type vlan id "$v"
  ip link set "$TRUNK.$v" up
done
STAFF=${STAFF:-$TRUNK.10}
ip link del vrrp4-10 2>/dev/null || true
ip link add vrrp4-10 link "$STAFF" addrgenmode random type macvlan mode bridge
ip link set vrrp4-10 address 00:00:5e:00:01:0a
# noprefixroute (step 6 fix): the staff subnet route stays on the VLAN interface. Without it the kernel sends
# traffic for 10.66.0.0/27 out of vrrp4-10, with the shared virtual MAC, and the other HQ router never answers ARP.
ip addr add 10.66.0.1/27 dev vrrp4-10 noprefixroute
ip link set vrrp4-10 up
sysctl -qw net.ipv4.ip_forward=1
echo "$(hostname): VLAN sub-interfaces on $TRUNK and the VRRP interface ready"
