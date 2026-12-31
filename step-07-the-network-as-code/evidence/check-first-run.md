# Batfish pre-change check: network/generated/ios

2026-12-31 11:57 UTC. Zones found: br1/staff, br2/staff, br3/staff, hq/staff, hq/servers, hq/atm, hq/guest, hq/voice, hq/mgmt.

**BLOCKED: Q1, Q2 failed. Don't apply this change.**

| | Question | Kind | Result |
| --- | --- | --- | --- |
| Q1 | Can a guest start any connection to anything inside Valmora (DNS and DHCP from hq-rtr aside)? | blocks | **FAIL** |
| Q2 | Can anything but the admin desktop's own zone start a connection to the management zone? | blocks | **FAIL** |
| Q3 | Can an ATM start a connection to anything but the ATM controller on 8443 (and NTP)? | blocks | pass |
| Q4 | Does every branch keep its path to HQ, with no route leak (no prefix claimed by the wrong router, nothing inside reachable from the internet)? | blocks | pass |
| W1 | Is there an access-list line that can never match? | warns | pass |
| W2 | Is anything defined but never used? | warns | pass |
| W3 | Did Batfish understand every line, with nothing referred to that doesn't exist? | warns | pass |
| W4 | Can a zone now start a connection to a zone it couldn't before (or lost one it had)? | warns | pass |

## Q1: FAIL

- from hq-rtr interface=GigabitEthernet0/1.40 [10.66.0.98:68->10.66.0.0:67 UDP]; path hq-rtr; EXITS_NETWORK; let through by GUEST-IN

## Q2: FAIL

- from br1-rtr interface=GigabitEthernet0/2 [10.66.1.2->10.66.0.161 OSPF]; path br1-rtr -> hq-rtr; ACCEPTED; let through by BR1-LAN-IN, WAN-IN
- from br2-rtr interface=GigabitEthernet0/2 [10.66.2.2->10.66.0.161 OSPF]; path br2-rtr -> hq-rtr; ACCEPTED; let through by BR2-LAN-IN, WAN-IN
- from br3-rtr interface=GigabitEthernet0/2 [10.66.3.2->10.66.0.161 OSPF]; path br3-rtr -> hq-rtr; ACCEPTED; let through by BR3-LAN-IN, WAN-IN
- from hq-rtr interface=GigabitEthernet0/1.40 [10.66.0.98:68->10.66.0.161:67 UDP]; path hq-rtr; ACCEPTED; let through by GUEST-IN
- from hq-rtr interface=GigabitEthernet0/1.50 [10.66.0.130:68->10.66.0.161:67 UDP]; path hq-rtr; ACCEPTED; let through by VOICE-IN
- from hq-rtr2 interface=GigabitEthernet0/1 [10.66.0.4->10.66.0.161 OSPF]; path hq-rtr2 -> br1-rtr -> hq-rtr; ACCEPTED; let through by WAN-IN

How Batfish sees the network: the WireGuard tunnels as point-to-point links, and the zone questions without the lines that only let answers back (`established`, `echo-reply`), so each flow found could start a connection. Source: network/checks/batfish.ts.
