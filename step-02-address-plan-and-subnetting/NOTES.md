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

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
