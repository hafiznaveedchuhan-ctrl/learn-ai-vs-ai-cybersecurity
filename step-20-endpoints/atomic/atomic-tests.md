# Atomic Red Team test set — Valmora staff desktop (step 20)

Safe, known test actions only, on lab desktops only (`/opt/atomic-red-team`). Each maps to an ATT&CK
technique and ends as **caught** (with the rule) or **gap** (with a plan). Your agent reads the test's
YAML and runs its shell command; no real malware, ever. Fill the result column from your lab run.

| # | ATT&CK | Atomic test (technique) | What it does (safe) | Detects with | Result |
| --- | --- | --- | --- | --- | --- |
| 1 | T1059.004 | T1059.004 (Unix shell) | a parent process spawns `/bin/sh -c` | `endpoint-shell-spawn-t1059.json` (+ auditd `exec`) | caught / gap: ___ |
| 2 | T1547.001 / T1053.003 | T1053.003 (cron) | adds a benign cron entry, then removes it | `endpoint-persistence-t1547.json` (auditd `persistence` + FIM) | caught / gap: ___ |
| 3 | T1204.002 | run a benign binary from `/tmp` | execute a copied `true`/echo binary from `/tmp` | `endpoint-unapproved-binary-t1204.json` (fapolicyd) | caught / gap: ___ |
| 4 | T1003.008 | T1003.008 (/etc/shadow read) | reads `/etc/shadow` (as root, harmless read) | auditd `cred_access` (add a Wazuh rule if gap) | caught / gap: ___ |
| 5 | T1070.004 | T1070.004 (file deletion) | deletes a file it created in `/var/log` | `log-deleted-t1070.json` (step 14) | caught / gap: ___ |

## How to run one (lab desktop only)

1. Your agent reads the test YAML: `/opt/atomic-red-team/atomics/T1059.004/T1059.004.yaml`.
2. You approve the exact command; the agent runs it on one lab desktop.
3. Check Wazuh/Sentinel for the alert and the case; note the time from action to alert.
4. If nothing fired, it's a **gap** — write the rule in `detections/wazuh/`, reload, and run the test again.

## Rails

Only Atomic's known-safe tests, on lab desktops in `SCOPE.md`. No test reaches the internet or another
host. Every run ends in a rule or a recorded gap — never left untested.
