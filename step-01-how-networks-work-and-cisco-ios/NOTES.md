# Step 01 notes: How Networks Work, and Cisco IOS

Lab: lab/up.sh · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-30 | Router login banner: what it says and what it must never reveal (design call) | A: a warning only ("Authorised access only. All activity is logged and monitored."), no bank name, model, version or admin name. B: the same warning plus the bank's name | Me | A. The banner is the first thing anyone logging in to the router sees, staff or attacker. It warns them up front, so someone who goes past it can't claim they didn't know, and the bank can show the warning was given. It never names the bank, the model, the version or an admin, because that would tell an attacker what to target. | If Valmora's legal team needed different words for a case to hold up in court. |

## What I did and how to repeat it

- Every router's management: `lab/configs/<router>/banner.txt` (a warning-only banner), `mgmt.sh` (SSH on, Telnet off, root login off), FRR `daemons` with mgmtd. `lab/up.sh` runs the management set-up on every router.
- Cisco IOS form beside each FRR config: `ios/basic-setup.txt` and `ios/<router>.txt`.
- Test: `bash tests/ssh-only.sh` checks each router: hostname and banner set, SSH listening on 22, nothing on Telnet, FRR's vty on loopback only, root login off, the admin password not in git, and the config surviving a restart. On a router container on 2026-12-30, the banner, SSH only and Telnet refused were checked by hand; the full test runs on my laptop with `lab/up.sh`.
- How to repeat: `lab/up.sh`, then `bash tests/ssh-only.sh` from the fork's top folder. Exit code 0 means every check passed.
- FRR doesn't keep `banner motd` or the hostname in its running config: the hostname is the container's name, and the banner is the file shown at SSH sign-in.

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
