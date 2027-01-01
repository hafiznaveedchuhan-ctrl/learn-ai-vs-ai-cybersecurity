# Valmora security profile (NIST CSF 2.0 Organizational Profile)

As NIST's Quick-Start Guide for Organizational Profiles describes (NIST SP 1301). Twelve outcomes that matter most
to Valmora, at least one from each of the six CSF 2.0 functions (GV, ID, PR, DE, RS, RC). Outcome numbers and
wording are from NIST CSF 2.0 (NIST CSWP 29).

**Current Profile** is filled from this fork only: what we do today, a rating 1 (not started) to 5 (done and
tested), and the evidence file (or "no evidence").

**Target, Priority and Reason are left for Naveed to fill in** — a target isn't always 5; it is the level that fits
the risk, the regulator's rules and what the bank can pay for, with one line on why.

| # | CSF 2.0 outcome | Current: what we do today | Rating | Evidence | Target | Priority | Reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| GV.RR-02 | Roles, responsibilities and authorities are established | Maker-checker + break-glass roles; incident roles in runbook | 4 | `insider/src/roles.ts`, `governance/incident-runbook.md` | | | |
| GV.OC-03 | Legal, regulatory and contractual requirements are understood | Control map to ISO/CSF/SBP; notify windows in runbook | 3 | `governance/control-map.md` | | | |
| ID.RA-01 | Vulnerabilities in assets are identified and recorded | AI red-team CI gate; supply-chain scans | 3 | `ai-redteam/`, `lab/configs/supply-chain/` | | | |
| ID.RA-09 | The authenticity and integrity of software/hardware is assessed | Tool-pinning, model checksum, dependency scans | 3 | `valmora-support/src/toolpin.ts`, `modelcheck.ts` | | | |
| PR.AA-05 | Access permissions enforce least privilege and separation of duties | Segmentation, zero-trust to payments, least-authority worker, maker-checker | 4 | `lab/configs/firewall/`, `valmora-support/src/tools.ts` | | | |
| PR.AA-03 | Users and services are authenticated | MFA for admins, OTP bound to transfer, password policy | 4 | `tools/password-policy/`, `otp/src/otp.ts` | | | |
| PR.DS-02 | Data in transit is protected | Email auth, egress allow-list, output filter | 3 | `lab/configs/mail/`, `valmora-support/src/output-filter.ts` | | | |
| PR.PS-06 | Secure SDLC practices are integrated | Prompt-injection hardening + red-team gate blocks merge | 3 | `valmora-support/src/hook.ts`, `ai-redteam/` | | | |
| DE.CM-01 | Networks and services are monitored | Detection rules, fraud monitoring, night-shift triage | 4 | `detections/`, `fraud-defense/`, `sentinel-night/` | | | |
| DE.AE-02 | Potentially adverse events are analysed | Night-shift triage: 3 outcomes, record-match close | 4 | `sentinel-night/src/triage.ts` | | | |
| RS.MA-01 | The incident response plan is executed | Runbook + kill switch; drill run on the laptop | 2 | `governance/incident-runbook.md` (drill = laptop) | | | |
| RC.RP-01 | The recovery plan is executed during/after an incident | Kill-switch restore; recover decision in runbook | 2 | `lab/configs/kill-switch/restore.sh` | | | |

Ratings reflect what exists in this fork (defensive build); the live drill, deploy and regulator sign-off raise
RS/RC once done on the laptop.
