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
