# Step 04 notes: Wireless and Network Access

Lab: lab/up.sh · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-30 | What happens to a device that fails 802.1X: blocked, or a quarantine VLAN (design call) | A: a quarantine VLAN that reaches only the help desk and the update server. B: block, no network at all | Me | B, block. A device that fails 802.1X gets no network at all on that switch port; no quarantine VLAN. The switch port is the door into the bank's network. If a device can't sign in, it gets nothing, so a laptop an attacker plugs into a wall socket can't reach any host to attack from. A quarantine VLAN would be one more zone that could be misconfigured and give an attacker a foothold. Staff whose laptop fails sign-in call the help desk, who fix it in person. | If blocked staff made the help desk too slow for branch work, I'd add a quarantine VLAN that reaches only the help desk and the update server. |

## What I did and how to repeat it

- Wi-Fi design: `wifi-design.md`.
- 802.1X on hq-sw1 eth3 (hq-staff1's port) with the RADIUS server (`lab/configs/radius`, `lab/configs/hq-sw1/dot1x.sh`, `dot1x-event.sh`). Test: `bash tests/dot1x.sh`, 7 passed, 0 failed (`evidence/test-dot1x.txt`): a signed-in desktop's frames pass, a wrong password is refused, the refused desktop gets no network, the switch logs blocked frames. Captures: `evidence/dot1x-eapol.pcap`, `dot1x-radius.pcap`, `radtest.txt`.
- Port security on hq-sw2 eth3 (hq-atm1's port). Test: `bash tests/port-security.sh`, 4 passed, 0 failed (`evidence/test-port-security.txt`): a second MAC shuts the port, it stays down until cleared, the ATM is pinned again.
- Cisco IOS form: `ios/access.txt`.
- How to repeat: `lab/up.sh`, then the two tests from the fork's top folder.

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
