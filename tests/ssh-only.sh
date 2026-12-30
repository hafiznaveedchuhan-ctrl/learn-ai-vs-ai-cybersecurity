#!/usr/bin/env bash
# Step 1: every router takes SSH and refuses Telnet, shows the banner, and keeps its config after a restart.
# Run from the fork's root with the lab up (lab/up.sh). Exit code 0 means every check passed.
set -uo pipefail
fail=0
check() { if eval "$2" >/dev/null 2>&1; then echo "PASS  $1"; else echo "FAIL  $1"; fail=1; fi; }
for r in hq-rtr br1-rtr br2-rtr br3-rtr; do
  c="clab-valmora-$r"
  check "$r: hostname set"           "docker exec $c vtysh -c 'show running-config' | grep -qx 'hostname $r'"
  check "$r: banner set"             "docker exec $c vtysh -c 'show running-config' | grep -q '^banner motd'"
  check "$r: sshd listening on 22"   "docker exec $c sh -c 'ss -tln | grep -q \":22 \"'"
  check "$r: nothing on Telnet (23)" "! docker exec $c sh -c 'ss -tln | grep -q \":23 \"'"
  check "$r: FRR vty on loopback only" "! docker exec $c sh -c 'ss -tln | grep -E \":26[0-9][0-9] \" | grep -v 127.0.0.1 | grep -q .'"
  check "$r: root login off"         "docker exec $c grep -q '^PermitRootLogin no' /etc/ssh/sshd_config.d/valmora.conf"
  check "$r: password not in git"    "! git grep -q -f lab/secrets/$r-admin.pw -- . 2>/dev/null"
done
# Survives a restart: branch 1's running config matches before and after.
before=$(docker exec clab-valmora-br1-rtr vtysh -c 'show running-config' | grep -v '^!' | grep -v 'Building\|Current configuration')
docker restart clab-valmora-br1-rtr >/dev/null && sleep 8
after=$(docker exec clab-valmora-br1-rtr vtysh -c 'show running-config' | grep -v '^!' | grep -v 'Building\|Current configuration')
check "br1-rtr: config survives a restart" "[ \"\$before\" = \"\$after\" ]"
exit $fail
