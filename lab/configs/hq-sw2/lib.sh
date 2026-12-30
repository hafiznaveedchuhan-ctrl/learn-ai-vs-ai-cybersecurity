# Shared switch functions, sourced by apply.sh (the same file is in hq-sw1/ and hq-sw2/).
# A Linux bridge with VLAN filtering is the switch; the kernel's spanning tree (IEEE 802.1D) protects it from loops.
# Every function is safe to run again: apply.sh rebuilds the switch from scratch each time.

# make_bridge PRIORITY: one VLAN-aware bridge, spanning tree on, with this bridge priority (lower wins the root).
make_bridge() {
  ip link del br0 2>/dev/null || true
  ip link add br0 type bridge vlan_filtering 1 vlan_default_pvid 0 stp_state 1 priority "$1" \
    forward_delay 400 hello_time 200 max_age 1200
  for v in $VLANS; do bridge vlan add dev br0 vid "$v" self; done
  ip link set br0 up
}

# access PORT VLAN: an edge port in one VLAN, untagged. Edge ports get BPDU guard: a BPDU arriving
# here means someone plugged in a switch, so the port is shut down (IOS: spanning-tree bpduguard enable).
access() {
  [ -e "/sys/class/net/$1" ] || return 0
  ip link set "$1" down; ip link set "$1" master br0
  bridge vlan del dev "$1" vid 1 2>/dev/null || true
  bridge vlan add dev "$1" vid "$2" pvid untagged
  bridge link set dev "$1" guard on cost 100   # guard = BPDU guard
  ip link set "$1" up
}

# trunk PORT: carries only our VLANs, tagged; untagged frames land in the native VLAN, which carries nothing.
trunk() {
  [ -e "/sys/class/net/$1" ] || return 0
  ip link set "$1" down; ip link set "$1" master br0
  bridge vlan del dev "$1" vid 1 2>/dev/null || true
  for v in $VLANS; do bridge vlan add dev "$1" vid "$v"; done
  bridge vlan add dev "$1" vid "$NATIVE" pvid untagged
  ip link set "$1" up
}

# bundle BOND PORT...: an LACP bundle (IEEE 802.3ad), fast LACPDUs, active mode (IOS: channel-group 1 mode active).
bundle() {
  b="$1"; shift
  ip link del "$b" 2>/dev/null || true
  ip link add "$b" type bond mode 802.3ad lacp_rate fast miimon 100 xmit_hash_policy layer3+4
  for p in "$@"; do
    [ -e "/sys/class/net/$p" ] || continue
    ip link set "$p" down; ip link set "$p" nomaster 2>/dev/null || true; ip link set "$p" master "$b"
  done
  ip link set "$b" up
}

# loop PORT...: two separate trunks with no bundle, so spanning tree has to block one (instruction 5's demonstration).
loop_trunks() { for p in "$@"; do trunk "$p"; done; }

# mgmt_ip ADDR/LEN GATEWAY: the switch's own address on the management VLAN (60), used to reach RADIUS
# and for SSH later (IOS: interface Vlan60 / ip address ... / ip default-gateway ...).
mgmt_ip() {
  ip link del mgmt 2>/dev/null || true
  bridge vlan add dev br0 vid 60 self
  ip link add link br0 name mgmt type vlan id 60
  ip addr add "$1" dev mgmt
  ip link set mgmt up
  ip route replace default via "$2" dev mgmt
}

finish() {
  # Nothing is left in VLAN 1, and no port is left out of the bridge by mistake.
  bridge vlan del dev br0 vid 1 self 2>/dev/null || true
  echo "$(hostname): VLANs $VLANS, native $NATIVE, STP priority $(cat /sys/class/net/br0/bridge/priority)"
}
