# Valmora's routers: FRRouting plus what a branch router does besides routing (all installed now, because the running lab is sealed):
# SSH management, nftables (access lists, NAT), WireGuard and strongSwan (VPNs), dnsmasq (DHCP relay and DNS), chrony (NTP),
# rsyslog (logs to Wazuh), net-snmp (SNMPv3, step 6), tc (QoS queues, step 6), conntrack (the PAT translation table, step 6) and tshark/tcpdump (captures).
# No SSH host keys here: up.sh makes a set on each router.
FROM quay.io/frrouting/frr:10.7.1
RUN apk add --no-cache openssh-server nftables wireguard-tools strongswan dnsmasq chrony rsyslog tshark tcpdump net-snmp iproute2-tc conntrack-tools
