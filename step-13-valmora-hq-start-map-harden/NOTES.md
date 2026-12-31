# Step 13 notes: Valmora HQ: Start It, Map It, Harden It

Lab: lab/up.sh --servers · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | Which three hardening changes come first, and why those? (design call) | 1: host firewall, default deny, only each server's own ports open. 2: remove services and packages no one asked for. 3: password policy and account lockout (with 2FA for admins). 4: logging and auditd. 5: SMB hardening on files (no guest, no SMBv1, signing required). 6: kernel settings (sysctl). SSH key-only and no root login are done on every server anyway | Me | 3 first, then 1 and 2. To stop brute-force attacks, strong passwords, account lockout and 2FA are essential. | ___ |

## What I did and how to repeat it

- **Map:** `assets.md` from the containers and a Kali scan (`nmap -sV`, `evidence/servers.xml`).
- **Harden:** `bash lab/configs/servers/apply.sh lynis before`, then `fix-default`, `harden`, `lynis after`. `harden.sh` does the design call's three changes (password policy + lockout, firewall from `ports.conf`, unneeded services off), SSH key-only, no root, admin MFA (`admin-mfa.sh`: synthetic admin `vadmin`, SSH key + TOTP code). Secrets are generated into `lab/secrets/`. `lab/up.sh --servers` reapplies all of it after a restart.
- **Lynis:** dc1 60 → 69, files 60 → 69, mail 60 → 69, web 59 → 61 (`evidence/lynis-*.dat`).
- **Admins:** `apply.sh accounts` (`evidence/admin-accounts.txt`): only root and vadmin can sign in; files' Samba admin and mail's staff have no shell.
- **Patch plan:** `patch-plan.md`, from `bash lab/configs/servers/patch-list.sh`.
- **Images changed:** dc1, files, mail (nftables, pwquality, pam_oath), web (nftables, Lynis), desktop (sshpass, oathtool). Rebuild once with `lab/build-images.sh`.

## Findings

- F-13-01 default password on files: Closed
- F-13-02 guest access and unneeded services: Closed
- F-13-03 anonymous LDAP on dc1: Open, step 17

See `FINDINGS.md`.

## Tests

`tests/default-passwords.sh`, `tests/admin-ssh.sh`, `tests/servers-work.sh`, `tests/lynis-raised.sh`, `tests/default-user-rule.sh`: all pass (`evidence/`).
