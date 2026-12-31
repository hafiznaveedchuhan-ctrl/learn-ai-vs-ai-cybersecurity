# Step 02 notes: Address Plan and Subnetting at Exam Speed

Lab: lab/up.sh --with netbox · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-30 | How to split addresses across 40 branches, and what an address tells you at a glance (design call) | A: a /24 per site, third octet = branch number (HQ 0), each zone a /27 in a fixed place. B: a /22 per site with /25 zones, more room but the third octet doesn't name the branch | Me | A, a /24 per site with the third octet as the branch number (HQ = 10.66.0.0/24, branch 17 = 10.66.17.0/24), and each zone a /27 in a fixed place (staff, servers, ATMs, guests, voice, management, two spare). An address should be a full identity: from 10.66.17.70 alone I can tell it is branch 17's ATM zone, which matters when an alert comes in at night. IPv6 follows the same pattern, so both read the same way. If a zone grows past 30 devices, I give it one of the two spare /27s or widen its mask, without renumbering the rest. | A branch that needs more than 60 devices in one zone, or more than 255 sites. |

## Hand-checked subnets

## Drill log

## What I did and how to repeat it

- `tools/subnet`: a TypeScript subnet calculator and plan generator. 24 Vitest tests pass (`cd tools/subnet && npm ci && npx vitest run`, run again on 2026-12-31).
- The plan: a /24 per site (third octet = site: HQ 0, branch N), /27 zones inside it, WAN links as /30s from 10.66.250.0/24, IPv6 `fd66:0:<site>::/48` with the zone in the fourth group. Generated into `plan-ipv4.md`, `plan-ipv6.md` and `plan.json` (`npm run plan`).
- NetBox: `tools/netbox-load` loads `plan.json` into NetBox (token from `lab/secrets/netbox.env`); `evidence/netbox-prefixes.csv` is NetBox's export after loading.
- How to repeat: `lab/up.sh --with netbox`, then the load in `tools/netbox-load`, then export the prefixes from NetBox and compare with `plan.json`.

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
