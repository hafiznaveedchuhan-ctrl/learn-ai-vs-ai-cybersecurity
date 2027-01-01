# Step 20 findings

Endpoint detection, allowlisting and disk encryption on Valmora's own lab desktops. Each finding closes
only with all five parts of the loop: find, attack, fix, prove, detect.

> Prove the attacks from your own lab runs (Atomic Red Team on lab desktops, the Raider drill) — no Docker
> in the cloud session, so the live runs are the laptop step. The rules, allowlist and standard are here.

## F-20-01: A desktop foothold (clicked link) ran unseen

- **Find:** a document/mail app could spawn a shell with no alert — the teller-click scenario.
- **Attack:** Atomic T1059.004 on a lab desktop (a process spawns `/bin/sh`).
- **Fix/Detect:** auditd `exec`/`shell_exec` (`lab/configs/endpoints/auditd.rules`) + Wazuh rule
  `detections/wazuh/endpoint-shell-spawn-t1059.json`; Sentinel case.
- **Prove:** run the Atomic test → alert + case within minutes; record the time.
- **Status:** Open until the lab run + alert are attached.

## F-20-02: An unapproved program could run

- **Find:** a downloaded tool from `/tmp` or home could execute.
- **Attack:** Atomic T1204.002 — run a benign binary from `/tmp` on a lab desktop.
- **Fix:** application allowlisting — `allowlist-teller.fapolicyd` (enforce on teller/kiosk) and
  `allowlist-poweruser.fapolicyd` (audit-first on power users), per the design call.
- **Prove:** approved program runs; the `/tmp` binary is blocked on the teller desktop (logged on the
  power-user desktop).
- **Detect:** `detections/wazuh/endpoint-unapproved-binary-t1204.json`.
- **Status:** Open until the lab run is attached.

## F-20-03: Persistence could be added quietly

- **Find:** a new cron/systemd/startup entry raised no alert.
- **Attack:** Atomic T1053.003 (benign cron entry).
- **Fix/Detect:** auditd `persistence` + FIM (`agent-endpoint.xml`) + Wazuh rule
  `detections/wazuh/endpoint-persistence-t1547.json`.
- **Prove:** add the cron entry → alert; remove it.
- **Status:** Open until the lab run is attached.

## F-20-04: Lost-laptop data exposure (disk encryption)

- **Find:** staff laptops had no written encryption standard / unverified state.
- **Fix:** `lab/configs/endpoints/disk-encryption-standard.md` (BitLocker/FileVault, IT-escrowed keys).
- **Prove:** your own computer's status recorded in NOTES.md (read-only `fdesetup`/`manage-bde`).
- **Status:** Open until the status is recorded.
