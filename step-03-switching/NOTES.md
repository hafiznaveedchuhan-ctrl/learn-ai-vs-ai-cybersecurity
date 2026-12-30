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

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
