#!/usr/bin/env bash
# Start Valmora HQ. Usage: lab/up.sh [--servers] [--soc] [--with <group>]...
#   (no flag)   the network: routers, switch, desktops, the edge and Kali
#   --servers   also dc1, files, web, mail and juice (from step 13)
#   --soc       also Wazuh on the SOC network (from step 14; needs about 4 GB more memory)
#   --with G    also a tool group, used only in the steps that need it (see lab/tools/run.sh):
#               netbox, batfish, ids, phish, bloodhound, ir, airt. netbox, batfish, bloodhound and airt don't need the lab running.
set -euo pipefail
cd "$(dirname "$0")"
CLAB_IMAGE="ghcr.io/srl-labs/clab:0.83.0"
ROOT="$(cd .. && pwd)"   # the fork's root: Kali's bind (../evidence-kali) lives outside lab/, so containerlab must see it too
clab() {  # containerlab runs from its own container image, so nothing is installed on your computer
  docker run --rm --privileged --network host --pid host \
    -v /var/run/docker.sock:/var/run/docker.sock -v /var/run/netns:/var/run/netns \
    -v "$ROOT":"$ROOT" -w "$PWD" "$CLAB_IMAGE" containerlab "$@"
}
SERVERS=0; SOC=0; LAB=1; WITH=()
while [ $# -gt 0 ]; do
  case "$1" in
    --servers) SERVERS=1 ;;
    --soc) SOC=1 ;;
    --with) shift; WITH+=("${1:-}") ;;
    *) echo "Unknown option: $1 (use --servers, --soc and --with <group>)"; exit 1 ;;
  esac
  shift
done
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
FILTER="hq-rtr,hq-rtr2,hq-sw1,hq-sw2,hq-admin,hq-staff1,hq-atm1,hq-guest1,hq-voice1,radius,br1-rtr,br1-staff1,br2-rtr,br2-staff1,br3-rtr,br3-staff1,edge,kali"
[ "$SERVERS" = 1 ] && FILTER="$FILTER,dc1,files,web,mail,juice"
clab deploy -t valmora.clab.yml --reconfigure --node-filter "$FILTER"
# Each router reads its saved configuration (lab/configs/<router>/frr.conf, mounted as /etc/frr) when it starts,
# and vtysh "write file" saves back to the same file. The switches' saved configurations are applied here
# (hq-sw2 first, so the LACP bundle has both ends when hq-sw1 brings it up):
for sw in hq-sw2 hq-sw1; do
  docker exec "clab-valmora-$sw" sh /etc/switch/apply.sh >/dev/null 2>&1 || echo "  $sw: switch configuration failed"
done
# Each host's address from the step 2 plan (until DHCP takes over in step 6):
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
# Router management (step 1): one local admin per router, SSH only. Each password is generated once into
# lab/secrets/<router>-admin.pw (git-ignored) and piped in, so it never appears in a config, a log or the chat.
for r in hq-rtr hq-rtr2 br1-rtr br2-rtr br3-rtr; do
  [ -f "configs/$r/mgmt.sh" ] || continue
  if [ ! -s "secrets/$r-admin.pw" ]; then
    (umask 077; openssl rand -base64 24 | tr -d '\n/+=' | cut -c1-24 > "secrets/$r-admin.pw")
  fi
  docker exec -i "clab-valmora-$r" sh /etc/frr/mgmt.sh < "secrets/$r-admin.pw" || echo "  $r: management set-up failed"
done
if [ "$SERVERS" = 1 ]; then
  echo "Server hardware (MAC) addresses, for your DHCP reservations (step 13):"
  for s in dc1 files web mail juice; do
    printf '  %-6s %s\n' "$s" "$(docker exec "clab-valmora-$s" cat /sys/class/net/eth1/address 2>/dev/null || echo '?')"
  done
fi
if [ "$SOC" = 1 ]; then
  (cd soc && ./soc-up.sh)
fi
for g in ${WITH[@]+"${WITH[@]}"}; do tools/run.sh up "$g"; done
./status.sh
