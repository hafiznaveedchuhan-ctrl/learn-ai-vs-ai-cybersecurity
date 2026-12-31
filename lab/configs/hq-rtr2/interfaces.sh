#!/bin/sh
# hq-rtr2's VRRP interface (step 5): the virtual gateway 10.66.0.1 on the staff VLAN (eth1, an access port in
# VLAN 10 on hq-sw1). FRR's vrrpd brings it up only if hq-rtr stops sending VRRP adverts and this router takes over.
set -eu
STAFF=${STAFF:-eth1}
ip link del vrrp4-10 2>/dev/null || true
ip link add vrrp4-10 link "$STAFF" addrgenmode random type macvlan mode bridge
ip link set vrrp4-10 address 00:00:5e:00:01:0a
# noprefixroute (step 6 fix): the staff subnet route stays on the VLAN interface. Without it the kernel sends
# traffic for 10.66.0.0/27 out of vrrp4-10, with the shared virtual MAC, and the other HQ router never answers ARP.
ip addr add 10.66.0.1/27 dev vrrp4-10 noprefixroute
ip link set vrrp4-10 up
sysctl -qw net.ipv4.ip_forward=1
echo "$(hostname): VRRP interface ready"
