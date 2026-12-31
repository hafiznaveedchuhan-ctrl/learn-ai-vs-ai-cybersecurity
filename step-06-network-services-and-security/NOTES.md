# Step 06 notes: Network Services and Security

Lab: lab/up.sh · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | Which traffic gets priority on a branch's link to head office, and what is dropped first when it is full (design call) | A: voice first, then ATM transactions, then the core banking app, then other staff traffic; guest internet dropped first. B: ATM first, then the core banking app, then voice; guest internet dropped first | Me | A. When a branch's link to HQ is full, voice goes first (EF), then ATM transactions, then the core banking app, then other staff traffic. Guest internet is dropped first. TCP checks every packet and sends a lost one again, so ATM and banking app traffic arrives complete and safe, only a little later. Voice runs on UDP, which sends straight away and never sends anything again; a voice packet that is late or lost breaks the call. So voice must get room first. | If voice traffic grew so large that no room was left for ATM transactions, I'd put a limit on voice so the ATM share is always kept. |

## What I did and how to repeat it

- Services on hq-rtr (10.66.0.33): DHCP (branches through their router's relay), DNS for valmora.lab, NTP, PAT to 203.0.113.2, syslog to the collector, SNMPv3, QoS marking, WireGuard tunnels to every branch with OSPF inside them. Access lists per zone in `lab/configs/*/nftables.nft`. Cisco IOS form: `ios/services.txt`, `ios/acls.txt`, `ios/vpn.txt`.
- Tests: `bash tests/services.sh` 36 passed, 0 failed (`evidence/test-services.txt`); `bash tests/zones.sh` 32 passed, 0 failed, one line per allow and deny rule (`evidence/zones.txt`); `tests/routing.sh` still 20 of 20.
- Proof files: `dora.txt` (DHCP), `dns-lookup.txt`, `ntp.txt`, `pat-translations.txt`, `snmp.txt`, `syslog-arrived.txt`, `qos-marked-packets.txt`, `wan-before.txt` and `wan-after.txt` (the WAN carries only WireGuard UDP).
- `evidence/build-notes.md` lists five faults found and fixed while testing, what only my laptop can test (QoS queues, real VLANs, kernel WireGuard) and four holes left for review.
- How to repeat: `lab/build-images.sh`, `lab/up.sh --servers`, then the three tests.

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
