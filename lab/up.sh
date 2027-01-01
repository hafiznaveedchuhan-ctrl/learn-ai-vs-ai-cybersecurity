#!/usr/bin/env bash
# Start Valmora HQ. Usage: lab/up.sh [--servers] [--soc] [--with <group>]...   or   lab/up.sh --restart <device>
#   (no flag)   the network: routers, switch, desktops, the edge and Kali
#   --servers   also dc1, files, web, mail and juice (in step 1, for its web page, and from step 13)
#   --soc       also Wazuh on the SOC network (from step 14; needs about 4 GB more memory)
#   --with G    also a tool group, used only in the steps that need it (see lab/tools/run.sh):
#               netbox, batfish, ids, phish, bloodhound, ir, airt. netbox, batfish, bloodhound and airt don't need the lab running.
#   --restart D restart one device, such as br1-rtr, and keep its cables (docker restart would unplug them)
set -euo pipefail
cd "$(dirname "$0")"
CLAB_IMAGE="ghcr.io/srl-labs/clab:0.83.0"
ROOT="$(cd .. && pwd)"   # the fork's root: Kali's bind (../evidence-kali) lives outside lab/, so containerlab must see it too
clab() {  # containerlab runs from its own container image, so nothing is installed on your computer
  docker run --rm --privileged --network host --pid host \
    -v /var/run/docker.sock:/var/run/docker.sock -v /var/run/netns:/var/run/netns \
    -v "$ROOT":"$ROOT" -w "$PWD" "$CLAB_IMAGE" containerlab "$@"
}
SERVERS=0; SOC=0; LAB=1; WITH=(); RESTART=
while [ $# -gt 0 ]; do
  case "$1" in
    --servers) SERVERS=1 ;;
    --soc) SOC=1 ;;
    --with) shift; WITH+=("${1:-}") ;;
    --restart) shift; RESTART="${1:-}"; [ -n "$RESTART" ] || { echo "Name one device, for example: lab/up.sh --restart br1-rtr"; exit 1; } ;;
    *) echo "Unknown option: $1 (use --servers, --soc, --with <group> and --restart <device>)"; exit 1 ;;
  esac
  shift
done
if [ -n "$RESTART" ]; then
  clab restart -t valmora.clab.yml --node "$RESTART"
  [ "$RESTART" != hq-sw1 ] || docker exec clab-valmora-hq-sw1 sh /etc/switch/apply.sh
  exit 0
fi
# Tools on their own (lab/up.sh --with netbox), or added to a running lab, don't restart the lab.
if [ "$SERVERS$SOC" = "00" ] && [ ${#WITH[@]} -gt 0 ]; then
  LAB=0
  for g in ${WITH[@]+"${WITH[@]}"}; do case "$g" in netbox|batfish|airt|bloodhound) ;; *) LAB=1 ;; esac; done
  # The lab is already up: just add the tools, without restarting it.
  docker ps --format '{{.Names}}' | grep -qx clab-valmora-hq-rtr && LAB=0
fi
if [ "$LAB" = 0 ]; then
  for g in ${WITH[@]+"${WITH[@]}"}; do tools/run.sh up "$g"; done
  exit 0
fi
# The SOC network is internal: Docker gives it no route out.
docker network inspect valmora-soc >/dev/null 2>&1 || \
  docker network create --internal --subnet 10.67.0.0/24 valmora-soc >/dev/null
mkdir -p ../evidence-kali secrets
FILTER="hq-rtr,hq-rtr2,hq-sw1,hq-sw2,hq-admin,hq-staff1,hq-atm1,hq-guest1,hq-voice1,radius,br1-rtr,br1-staff1,br2-rtr,br2-staff1,br3-rtr,br3-staff1,br4-rtr,br4-staff1,edge,kali"
[ "$SERVERS" = 1 ] && FILTER="$FILTER,dc1,files,web,mail,juice"
clab deploy -t valmora.clab.yml --reconfigure --node-filter "$FILTER"
# Each router reads its saved configuration (lab/configs/<router>/frr.conf, mounted as /etc/frr) when it starts,
# and vtysh "write file" saves back to the same file. The switches' saved configurations are applied here
# (hq-sw2 first, so the LACP bundle has both ends when hq-sw1 brings it up):
for sw in hq-sw2 hq-sw1; do
  docker exec "clab-valmora-$sw" sh /etc/switch/apply.sh >/dev/null 2>&1 || echo "  $sw: switch configuration failed"
done
# Fixed addresses from the step 2 plan (servers, the admin desktop, the ATM and Kali; the desktops use DHCP from step 6):
bash configs/hosts.sh || echo "  host addressing failed"
# Network access (step 4): the RADIUS server's shared secret and the synthetic staff accounts' passwords are
# generated once into lab/secrets/ (git-ignored) and piped in, never written in lab/configs/.
if [ ! -s secrets/radius-secret ]; then
  (umask 077; openssl rand -base64 24 | tr -d '\n/+=' > secrets/radius-secret)
fi
if [ ! -s secrets/radius-users.txt ]; then
  (umask 077; grep -v '^#' configs/radius/staff.txt | while read -r u; do
     [ -n "$u" ] && echo "$u $(openssl rand -base64 18 | tr -d '\n/+=')"; done > secrets/radius-users.txt)
fi
{ cat secrets/radius-secret; echo; cat secrets/radius-users.txt; } \
  | docker exec -i clab-valmora-radius sh /etc/valmora-radius/start.sh >/dev/null || echo "  radius: start failed"
# 802.1X on the HQ staff port (hq-sw1 eth3), and hq-staff1 signs in with the first synthetic account.
docker exec clab-valmora-radius cat /etc/ssl/certs/ssl-cert-snakeoil.pem > secrets/radius-ca.pem
docker exec -i clab-valmora-hq-sw1 sh /etc/switch/dot1x.sh eth3 < secrets/radius-secret >/dev/null || echo "  hq-sw1: 802.1X failed"
docker exec -i clab-valmora-hq-staff1 sh -c 'cat > /usr/local/share/valmora-radius-ca.pem' < secrets/radius-ca.pem
docker cp configs/desktops/dot1x-supplicant.sh clab-valmora-hq-staff1:/usr/local/bin/dot1x-supplicant.sh
head -1 secrets/radius-users.txt | docker exec -i clab-valmora-hq-staff1 sh /usr/local/bin/dot1x-supplicant.sh >/dev/null \
  || echo "  hq-staff1: 802.1X sign-in failed"
# Port security on the ATM port (hq-sw2 eth3): the ATM speaks once, so its address is the one pinned (sticky).
docker exec clab-valmora-hq-atm1 ping -c1 -W1 10.66.0.65 >/dev/null 2>&1 || true
docker exec clab-valmora-hq-sw2 sh /etc/switch/portsec.sh eth3 >/dev/null || echo "  hq-sw2: port security failed"
# Interfaces FRR can't create itself (step 5): hq-rtr's VLAN sub-interfaces, and the VRRP interface on both HQ routers.
for r in hq-rtr hq-rtr2; do
  docker exec "clab-valmora-$r" sh /etc/frr/interfaces.sh >/dev/null || echo "  $r: interfaces failed"
done
# Every router makes its own SSH host keys. With shared keys, whoever copies one could pretend to be any router.
for r in $(docker ps --filter "label=containerlab=valmora" --filter "label=role=router" --format '{{.Names}}'); do
  docker exec "$r" sh -c 'rm -f /etc/ssh/ssh_host_*; ssh-keygen -A >/dev/null'
done
# Router management (step 1): one local admin per router, SSH only. Each password is generated once into
# lab/secrets/<router>-admin.pw (git-ignored) and piped in, so it never appears in a config, a log or the chat.
for r in hq-rtr hq-rtr2 br1-rtr br2-rtr br3-rtr br4-rtr; do
  [ -f "configs/$r/mgmt.sh" ] || continue
  if [ ! -s "secrets/$r-admin.pw" ]; then
    (umask 077; openssl rand -base64 24 | tr -d '\n/+=' | cut -c1-24 > "secrets/$r-admin.pw")
  fi
  docker exec -i "clab-valmora-$r" sh /etc/frr/mgmt.sh < "secrets/$r-admin.pw" || echo "  $r: management set-up failed"
done
# ---------- step 6: tunnels, services, access lists, QoS, then DHCP for the desktops ----------
# Every router gets the shared service scripts (lab/configs/services/) in /usr/local/sbin.
ROUTERS="hq-rtr hq-rtr2 br1-rtr br2-rtr br3-rtr br4-rtr edge"
for r in $ROUTERS; do
  for f in router-services.sh wg.sh qos.sh; do docker cp "configs/services/$f" "clab-valmora-$r:/usr/local/sbin/$f" >/dev/null; done
done
# WireGuard keys: one key pair per router, generated once into lab/secrets/ (git-ignored). Only public keys leave it.
for r in hq-rtr br1-rtr br2-rtr br3-rtr br4-rtr; do
  if [ ! -s "secrets/wg-$r.key" ]; then
    (umask 077; docker exec "clab-valmora-$r" wg genkey > "secrets/wg-$r.key")
  fi
  docker exec -i "clab-valmora-$r" wg pubkey < "secrets/wg-$r.key" > "secrets/wg-$r.pub"
done
#   tunnel   HQ end         HQ WAN address      branch WAN address
for t in "1 br1-rtr 10.66.250.1 10.66.250.2" "2 br2-rtr 10.66.250.5 10.66.250.6" "3 br3-rtr 10.66.250.9 10.66.250.10" "4 br4-rtr 10.66.250.13 10.66.250.14"; do
  set -- $t
  docker exec -i clab-valmora-hq-rtr sh /usr/local/sbin/wg.sh "wg$1" "5182$1" "$(cat secrets/wg-$2.pub)" "$4:51820" \
    < secrets/wg-hq-rtr.key >/dev/null || echo "  hq-rtr: tunnel wg$1 failed"
  docker exec -i "clab-valmora-$2" sh /usr/local/sbin/wg.sh wg0 51820 "$(cat secrets/wg-hq-rtr.pub)" "$3:5182$1" \
    < "secrets/wg-$2.key" >/dev/null || echo "  $2: tunnel wg0 failed"
done
# The syslog collector first, so the routers' first messages arrive.
docker exec -i clab-valmora-radius sh -c 'mkdir -p /etc/valmora-syslog && cat > /etc/valmora-syslog/collector.sh' < configs/syslog/collector.sh
docker exec clab-valmora-radius sh /etc/valmora-syslog/collector.sh >/dev/null || echo "  radius: syslog collector failed"
# SNMPv3 passwords (auth and privacy), generated once into lab/secrets/ and piped in, like every other secret.
for f in snmp-auth snmp-priv; do
  [ -s "secrets/$f.pw" ] || (umask 077; openssl rand -base64 24 | tr -d '\n/+=' | cut -c1-20 > "secrets/$f.pw")
done
#   router   role     DHCP relay address (branches)
while read -r r role relay; do
  printf '%s\n%s\n' "$(cat secrets/snmp-auth.pw)" "$(cat secrets/snmp-priv.pw)" \
    | docker exec -i "clab-valmora-$r" sh /usr/local/sbin/router-services.sh "$role" $relay >/dev/null || echo "  $r: services failed"
done <<'ROLES'
hq-rtr  hq
hq-rtr2 hq2
br1-rtr branch 10.66.1.1
br2-rtr branch 10.66.2.1
br3-rtr branch 10.66.3.1
br4-rtr branch 10.66.4.1
edge    edge
ROLES
# The desktops ask for their addresses (DORA), through the relays for the branches.
bash configs/desktops/dhcp.sh || echo "  DHCP for the desktops failed"
if [ "$SERVERS" = 1 ]; then
  echo "Server hardware (MAC) addresses, for your DHCP reservations (step 13):"
  for s in dc1 files web mail juice; do
    printf '  %-6s %s\n' "$s" "$(docker exec "clab-valmora-$s" cat /sys/class/net/eth1/address 2>/dev/null || echo '?')"
  done
  # Step 13: a restarted server comes back with its default password and no hardening, so both are applied again
  # once you have done them (their secrets in lab/secrets/ show that you have).
  [ -s secrets/files-admin.pw ] && { bash configs/servers/apply.sh fix-default >/dev/null || echo "  files: default password fix failed"; }
  [ -s secrets/server-admin.totp ] && { bash configs/servers/apply.sh harden >/dev/null || echo "  servers: hardening failed"; }
fi
if [ "$SOC" = 1 ]; then
  (cd soc && ./soc-up.sh)
fi
for g in ${WITH[@]+"${WITH[@]}"}; do tools/run.sh up "$g"; done
./status.sh
