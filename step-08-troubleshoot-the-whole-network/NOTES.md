# Step 08 notes: Troubleshoot the Whole Network

Lab: lab/up.sh · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___
Defence video: ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | My troubleshooting method, and when I switch from one approach to another (design call) | 1: always bottom-up. 2: always divide and conquer (ping the gateway first). 3: by symptom: "nothing works" bottom-up; "one site is slow" follow that site's path; "one user can't reach one server" divide and conquer, then follow the packet's path; switch to another approach after 10 minutes with no answer | Me | 3. When one user can't reach one server, the cause is often a restriction on the way, like an access list or a firewall. Those restrictions are needed for security, so checking layer by layer is not enough: I have to follow the packet's whole path to see where it was stopped, why, and whether that stop was right. | If in the timed lab I spend more than 10 minutes on the wrong approach, I'll shorten the time before I switch. |

## What I did and how to repeat it

- Fault tool in `lab/faults/`: `catalogue.sh` holds 15 faults, three for each CCNA domain (each with plant, undo and a check that it took effect). `plant.sh` plants one per domain at random and writes the sealed `evidence/planted.md`; `restore.sh` undoes every planted fault and proves each is gone; `named.sh` records each command I name, my reason, the output and the time in `evidence/timed-lab-log.md`; `selftest.sh` plants and undoes every fault.
- `tests/milestone1.sh`: runs every test from steps 1 to 7, then checks that every OSPF neighbour is Full, every WireGuard tunnel had a handshake in the last 3 minutes, and no fault is left planted.
- Self-test on the cloud copy of the lab, 2026-12-31: 11 faults planted, took effect and were undone cleanly. Each fault's symptom was checked too (for example the MTU fault leaves the OSPF neighbour stuck in ExStart). Not runnable there: the three switch faults (no VLAN-filtering switches) and the SSH fault (no sshd in the cloud copy). `bash lab/faults/selftest.sh` on my laptop covers them.
- `tests/milestone1.sh --quick` on the cloud copy: services 36/36, zones 32/32, every OSPF neighbour Full on six routers, all four tunnels with a recent handshake.
- How to repeat: `lab/up.sh`, `bash lab/faults/selftest.sh`, then for the timed lab `bash lab/faults/plant.sh` and `bash lab/faults/named.sh start`, and afterwards `bash lab/faults/restore.sh` and `bash tests/milestone1.sh`.

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
