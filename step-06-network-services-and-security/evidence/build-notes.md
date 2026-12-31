# Step 06 build notes (what Claude built and tested, and what only your laptop can test)

Tested on Claude's cloud copy of the lab (namespaces instead of containers, same files and scripts):
`tests/services.sh` 36/36, `tests/zones.sh` 32/32, `tests/routing.sh` (step 5) 20/20. Outputs are in this folder.

## Before your first run

- **Rebuild the images:** `lab/images/router/Dockerfile` now adds `net-snmp`, `iproute2-tc` and `conntrack-tools`, and `lab/images/desktop/Dockerfile` adds `snmp`. Run `lab/build-images.sh` once, then `lab/down.sh` and `lab/up.sh --servers`.
- New secrets are generated into `lab/secrets/` by `lab/up.sh` (git-ignored): `snmp-auth.pw`, `snmp-priv.pw`, `wg-<router>.key` and `.pub`.

## Only your laptop can test these

- **QoS queues:** the cloud kernel has no HTB, so `qos.sh` (the queues) never ran there. Marking ran and is proven (EF and AF31 in `qos-marked-packets.txt`). Check with `tc -s class show dev wg0` on a branch router.
- **VLANs on the switches:** the cloud copy had no 802.1Q, so each HQ zone was a separate cable to hq-rtr. The rules don't depend on it, but run `tests/zones.sh` and `tests/services.sh` on your laptop to be sure.
- **Kernel WireGuard:** the cloud copy used `wireguard-go` (userspace). Your laptop's WSL kernel has WireGuard built in, which `wg.sh` uses.

## Fixes found while testing (each would have failed on your laptop too)

1. **DHCP relay answers dropped:** HQ answers a relay from its tunnel address (10.66.251.x), not 10.66.0.33, so the branch rule accepts DHCP answers from any Valmora address.
2. **hq-rtr couldn't reach hq-rtr2:** the VRRP address created a second route for the staff subnet on `vrrp4-10`, whose MAC both HQ routers share. `noprefixroute` in both `interfaces.sh` fixes it.
3. **Syslog collector wrote nothing:** Debian's rsyslog runs as the user `syslog`, so `collector.sh` gives it the log folder.
4. **SNMPv3 user not created:** `snmpd -C` skips the stored-user file, so the user is now created from a root-only file that is deleted after start-up.
5. **Backup link broke conversations:** with cost 50, br1 used hq-rtr2 when its tunnel failed. The request then skipped hq-rtr but the answer crossed it, and hq-rtr's stateful rules dropped it. The hq-rtr2 link now costs 200, so it is used only when hq-rtr fails, as step 5 intended.

## Changes to know about

- OSPF now runs inside the tunnels; the WAN interfaces left OSPF, so the WAN carries only encrypted UDP. A link failure now takes about 4 to 5 seconds (OSPF's dead interval), not 1, because a tunnel stays "up" when the cable under it fails. BFD would bring it back near 1 second.
- DHCP, DNS and NTP run on hq-rtr (10.66.0.33) instead of a separate dnsmasq container, so no new container uses memory.
- The ATM controller (10.66.0.45) has no server yet; the files server answers on that address so rule T1 can be tested.

## Left for your review (holes, not fixed)

- hq-rtr2 has no access lists. If hq-rtr fails, staff traffic through hq-rtr2 is not filtered.
- Guests may use the internal DNS server, so they can learn internal names.
- `B7` lets any transit traffic cross a branch router during a failover, trusting HQ to filter it.
- The voice VLAN has no rule out of its VLAN, so phones can't reach a call server elsewhere yet.

## Still yours in this step

Instruction 8 (the fault race), 10 (the AI-closed access-list reading), 11 (checker), 12 (reflection, commit, tag), and the NOTES.md sections.
