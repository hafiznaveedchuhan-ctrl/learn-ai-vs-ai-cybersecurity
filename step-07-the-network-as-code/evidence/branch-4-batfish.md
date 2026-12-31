# Batfish pre-change check: network/generated/ios

2026-12-31 12:56 UTC. Zones found: br1/staff, br2/staff, br3/staff, br4/staff, hq/staff, hq/servers, hq/atm, hq/guest, hq/voice, hq/mgmt.

**PASS: no blocking question failed. The change may go to a person for approval.**

| | Question | Kind | Result |
| --- | --- | --- | --- |
| Q1 | Can a guest start any connection to anything inside Valmora (DNS and DHCP from hq-rtr aside)? | blocks | pass |
| Q2 | Can anything but the admin desktop's own zone start a connection to the management zone? | blocks | pass |
| Q3 | Can an ATM start a connection to anything but the ATM controller on 8443 (and NTP)? | blocks | pass |
| Q4 | Does every branch keep its path to HQ, with no route leak (no prefix claimed by the wrong router, nothing inside reachable from the internet)? | blocks | pass |
| W1 | Is there an access-list line that can never match? | warns | pass |
| W2 | Is anything defined but never used? | warns | pass |
| W3 | Did Batfish understand every line, with nothing referred to that doesn't exist? | warns | pass |
| W4 | Can a zone now start a connection to a zone it couldn't before (or lost one it had)? | warns | warning |

## W4: warning

- NEW path br1/staff -> br4/staff
- NEW path br2/staff -> br4/staff
- NEW path br3/staff -> br4/staff
- NEW path br4/staff -> br1/staff
- NEW path br4/staff -> br2/staff
- NEW path br4/staff -> br3/staff
- NEW path br4/staff -> hq/servers
- NEW path br4/staff -> hq/staff
- NEW path br4/staff -> internet
- NEW path hq/mgmt -> br4/staff
- NEW path hq/staff -> br4/staff

How Batfish sees the network: the WireGuard tunnels as point-to-point links, and the zone questions without the lines that only let answers back (`established`, `echo-reply`), so each flow found could start a connection. Source: network/checks/batfish.ts.
