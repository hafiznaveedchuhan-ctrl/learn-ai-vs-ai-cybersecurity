# Valmora auditor questionnaire

Fifteen questions an auditor would ask, based on the regulator's technology-risk framework (SBP example). Each
answer links to evidence in this fork, or is marked **no evidence** with its gap in `security-profile.md`.

1. **How is access to the payments system restricted?** Default-deny segmentation; reachable only via an access
   proxy with managed-device + identity checks. Evidence: `lab/configs/firewall/segmentation.nft`,
   `lab/configs/access/payments.access-policy.json`.
2. **How do you stop one admin acting alone on a sensitive change?** Maker-checker: the approver is never the
   preparer; CISO can't self-approve; every attempt audited. Evidence: `insider/src/maker-checker.ts`.
3. **How is emergency ("break-glass") access controlled?** Senior roles only, 30-minute window, written reason,
   alert at once, always independent review (never self). Evidence: `insider/src/breakglass.ts`.
4. **How are high-value transfers protected against takeover?** OTP bound to the transfer (amount+payee), 48h
   cooling-off after SIM/device change, 2-signal holds. Evidence: `otp/src/otp.ts`, `fraud-defense/src/holdqueue.ts`.
5. **How do you detect money-mule networks?** Fan-out query ranks receivers by distinct senders; takeover scoring
   opens cases. Evidence: `fraud-defense/src/mule-query.ts`, `risk.ts`.
6. **How is the AI support worker prevented from moving money?** Least authority: it can only propose; no execute
   or pay tool exists; customer is from the verified session. Evidence: `valmora-support/src/tools.ts`.
7. **How do you defend the AI worker against prompt injection?** Untrusted text treated as data, fail-closed
   hooks, elicitation bound to customer+tool, red-team CI gate. Evidence: `valmora-support/src/hook.ts`, `context.ts`.
8. **How do you keep logs and audit trails trustworthy?** Append-only audit, broken-control (audit-gap) detection,
   segregation of duties. Evidence: `valmora-support/src/gateway.ts`, `detections/`, `sentinel-night/src/triage.ts`.
9. **How do you prevent data leaving through the AI worker?** Egress allow-list, output filter on links/images,
   redaction, per-tool keys with spend limits. Evidence: `valmora-support/src/output-filter.ts`, `keys.ts`.
10. **How do you tune alerts so real ones aren't lost in noise?** Severity budget: high-severity priority lane,
    low/medium tuned or dropped; replay shows the reduction. Evidence: `detections/`, `step-22-detection-engineering/replay/`.
11. **How does the night shift avoid closing a real incident?** Close only on a full record match; high-impact
    always escalates; else ask. Scorecard: 0 wrongly-closed. Evidence: `sentinel-night/src/triage.ts`.
12. **Can an AI action be taken without a person?** No: proposal-only workflow stops at wait_approval; the bridge
    refuses unapproved or off-list actions and has an emergency stop. Evidence: `sentinel-night/src/workflow.ts`, `bridge.ts`.
13. **What is your incident response plan, and who may take the app offline?** Runbook with tiered kill-switch
    authority (lead alone under a cost ceiling; exec within 15 min above). Evidence: `governance/incident-runbook.md`,
    `lab/configs/kill-switch/`.
14. **When do you notify the regulator, and from what moment?** From a person's confirmation that data was read,
    within the regulator's window; drafts prepared. Evidence: `governance/notifications/regulator.md`, runbook.
15. **How do you preserve evidence so it stays usable?** Volatile-first capture, SHA-256 hashes, work on copies,
    signed chain-of-custody log. **Live capture = no evidence yet** (Velociraptor runs on the laptop; gap: RS.MA-01
    in `security-profile.md`). Evidence: `governance/incident-runbook.md`, `incident-timeline-template.md`.
