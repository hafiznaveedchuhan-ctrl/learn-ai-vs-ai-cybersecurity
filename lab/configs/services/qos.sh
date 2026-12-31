#!/bin/sh
# Step 6: queues on a site's link(s) to head office, in the order of the design call.
# Marks are set by nftables.nft (chain mark); this file only queues by mark. Usage: sh qos.sh <iface> [<iface>...]
# The queue sits on the WireGuard interface, because WireGuard doesn't copy the inner mark to the encrypted packet:
# on the WAN interface every packet looks the same. The lab's WAN is shaped to 10 Mbit/s so the queues matter.
#   class  mark        share (guaranteed / most)   priority
#   1:10   EF 46       3 / 3.3 Mbit/s (a third)    0  voice first, but capped so ATMs keep their share (design call)
#   1:20   AF41 34     2 / 10 Mbit/s               1  ATM transactions
#   1:30   AF31 26     3 / 10 Mbit/s               2  core banking app
#   1:40   0 (other)   1.5 / 10 Mbit/s             3  other staff traffic (the default)
#   1:50   CS1 8       0.5 / 2 Mbit/s              4  guest internet: dropped first
# IOS form: ios/services.txt (class-map, policy-map, priority percent 33, service-policy output).
set -u
RATE=${RATE:-10mbit}
for IF in "$@"; do
  ip link show "$IF" >/dev/null 2>&1 || { echo "qos: $IF missing"; continue; }
  tc qdisc del dev "$IF" root 2>/dev/null
  tc qdisc add dev "$IF" root handle 1: htb default 40 || { echo "qos: $IF: this kernel has no HTB queueing"; continue; }
  tc class add dev "$IF" parent 1: classid 1:1 htb rate "$RATE" ceil "$RATE"
  tc class add dev "$IF" parent 1:1 classid 1:10 htb rate 3mbit   ceil 3300kbit prio 0
  tc class add dev "$IF" parent 1:1 classid 1:20 htb rate 2mbit   ceil "$RATE" prio 1
  tc class add dev "$IF" parent 1:1 classid 1:30 htb rate 3mbit   ceil "$RATE" prio 2
  tc class add dev "$IF" parent 1:1 classid 1:40 htb rate 1500kbit ceil "$RATE" prio 3
  tc class add dev "$IF" parent 1:1 classid 1:50 htb rate 500kbit ceil 2mbit  prio 4
  # The DSCP is the top 6 bits of the old TOS byte: EF 46 = 0xb8, AF41 34 = 0x88, AF31 26 = 0x68, CS1 8 = 0x20.
  tc filter add dev "$IF" parent 1: protocol ip prio 1 u32 match ip dsfield 0xb8 0xfc flowid 1:10
  tc filter add dev "$IF" parent 1: protocol ip prio 2 u32 match ip dsfield 0x88 0xfc flowid 1:20
  tc filter add dev "$IF" parent 1: protocol ip prio 3 u32 match ip dsfield 0x68 0xfc flowid 1:30
  tc filter add dev "$IF" parent 1: protocol ip prio 4 u32 match ip dsfield 0x20 0xfc flowid 1:50
  # Short queues for voice: a late voice packet is useless, so it is better dropped than delayed.
  tc qdisc add dev "$IF" parent 1:10 handle 10: pfifo limit 20
  for c in 20 30 40 50; do tc qdisc add dev "$IF" parent 1:$c handle $c: fq_codel; done
  echo "qos: $IF ready"
done
