# Valmora risk register

Likelihood (L) and impact (I): 1 low to 5 high. Score = L x I. Owner is a role, not a person.

| ID | Risk | L | I | Score | Owner | Treatment | Evidence / control |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R-01 | Customer data exfiltrated from a customer-facing server | 3 | 5 | 15 | CISO | Segmentation, egress controls, night-shift detection, kill switch | Steps 19, 26, 31, 32 |
| R-02 | Account takeover drains funds via money mules | 3 | 5 | 15 | Head of Fraud | OTP bound to transfer, 2-signal holds, mule fan-out query | Steps 28, 29 |
| R-03 | Insider abuses admin rights (acts alone, break-glass misuse) | 2 | 5 | 10 | CISO | Maker-checker, break-glass with independent review, admin alerts | Step 30 |
| R-04 | AI support worker manipulated by prompt injection | 3 | 4 | 12 | Head of AI | Untrusted-data handling, fail-closed hooks, elicitation, CI gate | Steps 24, 27 |
| R-05 | Poisoned memory/tool/model changes the worker's limits | 2 | 4 | 8 | Head of AI | Provenance, hard limits in code, tool-pinning, model checksum | Step 25 |
| R-06 | Phishing lands credentials / a malicious OAuth grant | 3 | 4 | 12 | CISO | Email auth, tiered phishing triage, OAuth-grant detection | Steps 21, 31 |
| R-07 | Supply-chain: leaked secret or vulnerable dependency | 3 | 4 | 12 | Head of Eng | gitleaks/OSV/Trivy, least-privilege keys, key rotation | Steps 21, 26 |
| R-08 | Ransomware encrypts a shared drive | 2 | 5 | 10 | CISO | Endpoint allow-listing, night-shift ransomware signal, backups | Steps 20, 31 |
| R-09 | Incident not reported to the regulator in time | 2 | 5 | 10 | CISO | Runbook notify-clock from person-confirmation, drafted notices | Step 32 |
| R-10 | Audit log tampered / monitoring disabled | 2 | 4 | 8 | CISO | Append-only audit, broken-control detection, segregation of duties | Steps 26, 30, 31 |
