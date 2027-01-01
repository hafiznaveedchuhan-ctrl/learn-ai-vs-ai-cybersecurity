# Step 20 notes: Endpoints

Live: https://sentinel-step-NN.<your-subdomain>.workers.dev/mcp   (from step 10)
Lab: lab/up.sh --servers · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: a safe test payload on a lab desktop raises an alert and a Sentinel case within minutes; an unapproved binary won't run; the disk-encryption standard is written and my own computer's status recorded; and each Atomic test is caught or logged as a gap with a plan.

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | Do you run application allowlisting in audit mode or enforce it, and where? (design call) | 1: enforce everywhere day one. 2: audit everywhere first, then enforce. 3: by role — enforce on fixed-role teller/kiosk desktops now, audit-first on power users (IT/devs). | Me | 3. Teller/kiosk desktops run a fixed, predictable set and are the exact machine the teller clicked, so enforce there from day one; power users run many tools, so enforcing blind would break their day — audit first, build the allowlist from what they run, then enforce. | ___ |

## Scope of this session

Built the defensive parts here: the auditd ruleset and agent endpoint config, role-based application
allowlisting (teller enforce / power-user audit), the disk-encryption standard, three endpoint detection
rules, and the Atomic Red Team test map. The live runs (Atomic tests on lab desktops, the disk-encryption
check on my own computer, the Raider drill) need the lab / a real machine — no Docker here. Instruction 8
(Raider drill) is not done: Raider, the autonomous attack agent, was not built.

## What I did and how to repeat it

- **Endpoint config (`lab/configs/endpoints/`):** `auditd.rules` (exec, persistence, cred reads, temp-dir
  exec), `agent-endpoint.xml` (FIM on startup/cron/systemd + fapolicyd log), `allowlist-teller.fapolicyd`
  (enforce), `allowlist-poweruser.fapolicyd` (audit/permissive), `disk-encryption-standard.md`.
- **Detections (`detections/wazuh/`):** shell-spawn T1059, persistence T1547/T1053, unapproved-binary
  T1204.
- **Atomic (`step-20-endpoints/atomic/atomic-tests.md`):** five tests mapped to ATT&CK, each → a rule or a
  gap; how to run one safely on a lab desktop.
- **Findings (`FINDINGS.md`):** F-20-01 foothold, 02 unapproved program, 03 persistence, 04 disk.
- To repeat: apply auditd + agent config on desktops, load the fapolicyd rules by role, reload the Wazuh
  rules, run the Atomic set, and record the disk-encryption status of your own computer in this file.

## Why each choice is the fix

- **Behaviour, not files:** auditd + Wazuh catch a document spawning a shell or a new persistence entry, so
  a brand-new payload is caught by what it does.
- **Allowlisting by role:** the fixed-role desktop is protected from day one; the varied one isn't broken.
- **Disk encryption:** protects a lost/stolen disk — not a running unlocked machine, which the other
  controls cover.

## Drill

___ (instruction 8 Raider drill — not run)

## AI-closed check

___ (instruction 9 — read auditd events, find the document-spawned-shell, name the ATT&CK technique)

## What was stopped

___

## Practice

Practice: ___
Missed: ___

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
