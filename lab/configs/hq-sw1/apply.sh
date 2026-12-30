#!/bin/sh
# hq-sw1: HQ's core switch (step 3). The IOS form of every line is in ios/switching.txt.
# Design call (step 03 NOTES.md): hq-sw1 is the spanning-tree root (priority 4096), hq-sw2 the backup root (8192);
# the trunks' native VLAN is 999, which carries nothing; VLAN 1 is used nowhere.
# VLANs (step 2 plan): 10 staff, 20 servers, 30 ATMs, 40 guests, 50 voice, 60 management.
# Ports: eth1 trunk to hq-rtr · eth2 hq-admin (60) · eth3 hq-staff1 (10) · eth4 radius (60) · eth5 hq-rtr2 (10)
#        eth10-14 dc1, files, web, mail, juice (20) · eth20+eth21 LACP bundle bond0 to hq-sw2 (trunk)
set -eu
VLANS="10 20 30 40 50 60"
NATIVE=999
SW=/etc/switch/lib.sh
. "$SW"

make_bridge 4096
trunk eth1                       # to hq-rtr: every zone, tagged
if [ "${LOOP:-0}" = 1 ]; then       # instruction 5: two plain trunks, so spanning tree must block one
  loop_trunks eth20 eth21
else
  bundle bond0 eth20 eth21         # to hq-sw2: LACP (802.3ad), active
  trunk bond0
fi
access eth2 60                   # hq-admin
access eth3 10                   # hq-staff1
access eth4 60                   # radius
access eth5 10                   # hq-rtr2 (step 5: VRRP backup gateway for staff)
for p in eth10 eth11 eth12 eth13 eth14; do access "$p" 20; done   # servers (lab/up.sh --servers)
mgmt_ip 10.66.0.162/27 10.66.0.161     # management VLAN 60
finish
