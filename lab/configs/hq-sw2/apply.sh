#!/bin/sh
# hq-sw2: HQ's second switch (step 3), the spanning-tree backup root. IOS form: ios/switching.txt.
# Ports: eth1+eth2 LACP bundle bond0 to hq-sw1 (trunk) · eth3 hq-atm1 (30) · eth4 hq-guest1 (40) · eth5 hq-voice1 (50)
set -eu
VLANS="10 20 30 40 50 60"
NATIVE=999
SW=/etc/switch/lib.sh
. "$SW"

make_bridge 8192
if [ "${LOOP:-0}" = 1 ]; then       # instruction 5: two plain trunks, so spanning tree must block one
  loop_trunks eth1 eth2
else
  bundle bond0 eth1 eth2
  trunk bond0
fi
access eth3 30                   # hq-atm1
access eth4 40                   # hq-guest1
access eth5 50                   # hq-voice1
mgmt_ip 10.66.0.163/27 10.66.0.161     # management VLAN 60
finish
