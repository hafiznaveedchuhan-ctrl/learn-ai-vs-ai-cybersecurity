# Step 05 notes: Routing Between Sites

Lab: lab/up.sh · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | Which links OSPF should prefer, and the backup path for each branch (design call) | A: each branch's own link to HQ is the main path (cost 10); a branch-to-branch link is the backup (cost 100); never two equal-cost paths. B: equal costs on all links, OSPF shares traffic over both paths (ECMP) | Me | A. Each branch's own link to HQ is the main path (cost 10). The backup is a link between branches (cost 100): br1 and br3 fall back through br2, and br2 falls back through br1. Two paths never have the same cost. Traffic must always reach its site by one known path. With equal costs, half the traffic goes the other way and replies can come back by a different path; a firewall drops those replies, and the logs can't show which way a packet went. So the path through br2 is used only when a main link fails. | If one link became too slow at peak times, and the firewall could track both paths together, I'd consider sharing traffic over both paths. |

## What I did and how to repeat it

- OSPF between HQ and the branches, each branch summarised as one /24 at HQ, a floating static route on br1 as the backup, VRRP between hq-rtr and hq-rtr2 for 10.66.0.1. Configs in `lab/configs/*/frr.conf`; Cisco IOS form in `ios/routing.txt`.
- Test: `bash tests/routing.sh`, 20 passed, 0 failed (`evidence/test-routing.txt`).
- Failover counts (`evidence/failover-counts.txt`), pings at 5 per second: br1's link down, 5 of 75 lost; OSPF down on br1 (the floating static takes over), 0 of 75 lost; hq-rtr down (VRRP moves to hq-rtr2), 5 of 75 lost.
- Routing tables before and after each failure: `evidence/route-*.txt`, `ospf.txt`, `static-routes.txt`, `vrrp-hq-rtr2-after.txt`.
- How to repeat: `lab/up.sh`, then `bash tests/routing.sh` (the link-failure part takes a few minutes).

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
