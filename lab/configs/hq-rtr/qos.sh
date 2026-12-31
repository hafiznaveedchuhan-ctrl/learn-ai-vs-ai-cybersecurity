#!/bin/sh
# hq-rtr: queues on the three tunnels to the branches (shared script: lab/configs/services/qos.sh).
sh /usr/local/sbin/qos.sh wg1 wg2 wg3 wg4
