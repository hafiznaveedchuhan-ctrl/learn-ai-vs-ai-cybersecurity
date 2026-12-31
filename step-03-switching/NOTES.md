# Step 03 notes: Switching

Lab: lab/up.sh · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-30 | Which switch is the spanning-tree root, and which VLAN is native on the trunks (design call) | A: hq-sw1 root (4096), hq-sw2 backup root (8192), native VLAN 999 with nothing on it, VLAN 1 unused. B: leave both at their defaults (root chosen by lowest MAC, native VLAN 1) | Me | A. hq-sw1 is the spanning-tree root (priority 4096), hq-sw2 the backup root (8192), and the trunk's native VLAN is an unused VLAN 999 that carries nothing, with VLAN 1 used nowhere. VLANs keep each zone apart so I can test and defend each one on its own, but that only holds if nothing can jump between them. An unused native VLAN stops VLAN hopping through untagged frames, and choosing the root myself means traffic takes the path I designed, not whichever old switch has the lowest MAC address. | If hq-sw2 became the better-connected core switch, it should be the root instead. |

## What I did and how to repeat it

- `lab/valmora.clab.yml`: hq-sw2 and the desktops hq-atm1, hq-guest1 and hq-voice1 added.
- `lab/configs/hq-sw1` and `hq-sw2`: `apply.sh` and `lib.sh` set up Linux VLAN-filtering bridges: the VLANs per port, the trunk, the root bridge, BPDU guard on access ports and the LACP bundle (bond0) between the switches. `lab/configs/hosts.sh` puts each desktop in its VLAN.
- Cisco IOS form: `ios/switching.txt`.
- Tests: `bash tests/switching.sh` (VLANs 10 to 60, no port in VLAN 1, the trunk's native VLAN 999, spanning tree, hq-sw1 as root and hq-sw2 as backup root, BPDU guard, the LACP bundle, and the trunk to hq-rtr carrying only our VLANs) and `bash tests/zones.sh`.
- Not yet run on a real lab: the cloud copy's kernel had no bridge VLAN filtering or bonding, so `tests/switching.sh` still has to run on my laptop with `lab/up.sh`.

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
