# Valmora control map

Each control built across this bootcamp, linked to ISO/IEC 27001 Annex A, NIST CSF 2.0 and the State Bank of
Pakistan's Enterprise Technology Governance & Risk Management Framework (the worked example), with the evidence
file in this fork. A control map starts from what exists, so what is missing shows up in the security profile, not
here.

| Control | Built in | ISO 27001 Annex A | NIST CSF 2.0 | SBP framework | Evidence in fork |
| --- | --- | --- | --- | --- | --- |
| Network segmentation, default-deny | Step 19 | A.8.20, A.8.22 | PR.IR-01, PR.AA-05 | Technology risk: network security | `lab/configs/firewall/segmentation.nft` |
| Zero-trust access to payments | Step 19 | A.8.3, A.5.15 | PR.AA-05 | Access control | `lab/configs/access/payments.access-policy.json` |
| Endpoint allow-listing, FIM, auditd | Step 20 | A.8.7, A.8.19 | PR.PS-01, DE.CM-01 | Endpoint security | `lab/configs/endpoints/` |
| Server hardening, MFA for admins | Step 13, 17 | A.8.5, A.8.9 | PR.AA-03, PR.PS-01 | Access control; config mgmt | `lab/configs/servers/`, `tools/password-policy/` |
| Password policy (NIST 800-63B) | Step 17 | A.5.17 | PR.AA-01 | Access control | `tools/password-policy/src/policy.ts` |
| Email auth (SPF/DKIM/DMARC) | Step 21 | A.5.14 | PR.DS-02 | Email security | `lab/configs/mail/dns-records.md` |
| Phishing triage (tiered) | Step 21 | A.6.3, A.8.16 | DE.CM-09 | Awareness; monitoring | `tools/phish-triage/` |
| Supply-chain scanning (gitleaks/OSV/Trivy) | Step 21 | A.8.30, A.5.21 | ID.RA-09, PR.PS-02 | Third-party risk | `lab/configs/supply-chain/` |
| Detection rules + alert-fatigue tuning | Step 22 | A.8.15, A.8.16 | DE.CM-01, DE.AE-02 | Monitoring & logging | `detections/` |
| AI support worker, least authority | Step 23 | A.8.2, A.5.15 | PR.AA-05 | Access control | `valmora-support/src/tools.ts` |
| Prompt-injection hardening | Step 24 | A.8.28 | PR.PS-06 | Secure SDLC | `valmora-support/src/hook.ts`, `context.ts` |
| Provenance for memory/tools/models | Step 25 | A.8.28, A.5.23 | PR.DS-06, ID.RA-09 | Data integrity; third-party | `valmora-support/src/memory.ts`, `toolpin.ts` |
| Data-leak & egress controls, audit gateway | Step 26 | A.8.12, A.8.15 | PR.DS-02, DE.CM-09 | Data loss prevention; logging | `valmora-support/src/output-filter.ts`, `gateway.ts` |
| AI red-team CI gate | Step 27 | A.8.29, A.8.31 | ID.RA-01, PR.PS-06 | Secure SDLC; testing | `ai-redteam/` |
| OTP bound to transfer, cooling-off | Step 28 | A.8.5 | PR.AA-03 | Transaction security | `otp/src/otp.ts`, `cooloff.ts` |
| Account-takeover & mule detection | Step 29 | A.8.16 | DE.CM-01, DE.AE-03 | Fraud monitoring | `fraud-defense/src/risk.ts`, `holdqueue.ts` |
| Maker-checker, break-glass, admin alerts | Step 30 | A.5.3, A.8.2 | PR.AA-05, GV.RR-02 | Segregation of duties | `insider/src/maker-checker.ts`, `breakglass.ts` |
| Night-shift triage, proposal-only, bridge | Step 31 | A.5.24, A.8.16 | RS.AN-01, DE.AE-02 | Incident detection | `sentinel-night/src/` |
| Incident runbook + kill switch | Step 32 | A.5.24, A.5.26, A.5.29 | RS.MA-01, RS.CO-02 | Incident management; BCP | `governance/incident-runbook.md`, `lab/configs/kill-switch/` |
| Incident notifications (regulator/police/customer) | Step 32 | A.5.5, A.5.6, A.6.8 | RS.CO-02, RS.CO-03 | Regulatory reporting | `governance/notifications/` |

Mappings are indicative for a bootcamp, not a certified assessment. Clause numbers follow ISO/IEC 27001:2022 Annex
A and NIST CSF 2.0.
