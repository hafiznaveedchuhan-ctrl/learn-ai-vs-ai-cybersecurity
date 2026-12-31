# Step 07 notes: The Network as Code

Lab: lab/up.sh · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | Which questions must the check answer before any change is applied, and which block a change outright (design call) | A: strict. Four questions block a change outright (guests reaching inside, anything but the admin desktop reaching management, ATMs reaching anything but the ATM controller, a route leak or a site losing its path to HQ); unused ACL lines and new paths only warn. B: soft. Every question only warns, and a person makes the final call | Me | A. At a bank a sensitive change has to be checked point by point, at an expert level, before it reaches the network. One small mistake, like a guest reaching the file server, can cause a very big loss, and a warning is easy to click past at 2 a.m., so the most dangerous holes must stop the change by themselves. | If a blocking check kept stopping safe changes by mistake, I'd fix the check, never turn it into a warning. |

## What I did and how to repeat it

- NetBox as the source of truth: `tools/netbox-load` plus `network/src/seed.ts` (a one-time import of today's routers). `npm run generate` writes FRRouting, Cisco IOS, nftables and hq-rtr's DHCP scopes from NetBox. `npm run compare`: no difference with `lab/configs/` (`evidence/generator-vs-lab.txt`), also after rebuilding NetBox from empty.
- The check (`network/checks/batfish.ts`, Batfish): four blocking questions (Q1 to Q4) and four warnings (W1 to W4). First run: BLOCKED on Q1 and Q2 (`evidence/check-first-run.md`). Q2 found a real hole: any inside address could send OSPF and VRRP to the routers.
- Change 1 (OSPF and VRRP only from the routers): `npm run policy` (`change-1-policy-diff.txt`), generate, check PASS (`check-today.md`), apply on six routers with a health check (`apply-change-1.txt`). After it: `tests/zones.sh` 32/32 and `tests/services.sh` 36/36 (`*-after-change-1.txt`).
- Rollback drill: a bad change on br2-rtr failed the health check and was rolled back automatically (`evidence/rollback-drill.txt`).
- A blocked proposal: "let guests print" is stopped by Q1 (`network/proposals/`).
- Branch 4 (PR #1, merged 2026-12-31): added in NetBox, generated, checked (Q1 to Q4 pass, W4 warns about 11 expected new paths, `branch-4-batfish.md`), applied (`branch-4-apply.txt`). br4-staff1 got 10.66.4.10 by DHCP; with wg0 down, traffic moved to the backup path and came back in about 18 seconds. After the merge, compare showed no difference.
- NetBox MCP server, read-only (`network/mcp/`, `.mcp.json`), token from `lab/secrets/`: `evidence/netbox-mcp.md`.
- How to repeat: in `network/`, `npm ci`, then `npm run generate`, `npm run compare`, `npm run check` and `npm run apply`.

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
