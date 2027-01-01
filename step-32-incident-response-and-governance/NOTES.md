# Step 32 — Incident Response and Governance

## Design call
The question: who may press the kill switch (turn off the mobile app and internet banking while branches and
ATMs keep working), and when?

The sharp part: the app earns money every hour it is up, so turning it off has a real cost; but while data is
leaving, every minute it stays up costs more. Who carries that decision at 2 a.m.?

Options I weighed:
1. Only the CISO or a senior may press it, always. Safe and accountable, but at 2 a.m. the app stays up while the
   approval is chased, and an active intrusion keeps taking data in the meantime.
2. Tiered by severity and cost. For a clear, active incident (data leaving, a live intrusion on a customer-facing
   server) the on-call incident lead may press it alone, time-boxed and under a cost ceiling, and logs who and
   why. Above that ceiling, or when the picture is unclear, the CISO or ops-lead decides and must answer within
   15 minutes. A planned, non-urgent shutdown takes two people.
3. Any SOC analyst may press it at once, reviewed afterwards. Fastest, but a false trip is expensive and no one
   carries the call.

**Chosen: option 2.** Reason: at a bank, when customer data is actively leaving, minutes matter more than the
hourly revenue, so the lead must be able to act at 2 a.m. without waiting. But a costly or ambiguous call is the
executive's to carry, with a hard 15-minute answer so "escalate" never means "stall". This mirrors how real banks
run it: a duty lead acts alone under a cost limit, and the director decides above it.

The kill switch's conditions, from this call:
- On-call incident lead, alone: confirmed active data exfiltration or live intrusion on a customer-facing system;
  estimated outage cost under the ceiling; time-boxed (re-confirm at 60 min); logged with who, when and why.
- CISO or ops-lead (answer within 15 min): outage cost over the ceiling, or the incident is not yet confirmed.
- Two-person: any planned or non-urgent shutdown.

<!-- design-call-slice -->

## Scope of this session
Part 1: the runbook, the kill-switch config, the notification drafts, the post-mortem structure and the
governance pack (control map, risk register, security profile, auditor questionnaire). The live drill (Raider
reaching a server, Velociraptor memory/disk capture, the kill switch shown working in the running lab) is the
laptop, because it needs Docker and the sealed lab. My conclusions in the post-mortem and the targets/priorities
in the security profile are left for Naveed, as the step asks.

## What I did
- governance/incident-runbook.md — roles, the first hour minute by minute, the kill switch from design call 2,
  containment options, evidence rules (chain of custody), and who is told when.
- lab/configs/kill-switch/ — kill-switch.sh (turns off app + internet banking at the lab edge, leaves branches
  and ATMs up), restore.sh, and README; applied and shown working on the laptop.
- governance/control-map.md — each control built across the bootcamp linked to ISO 27001 Annex A, NIST CSF 2.0
  and the State Bank of Pakistan framework, with the evidence file in the fork.
- governance/risk-register.md — the bank's top risks, likelihood/impact, owner, treatment.
- governance/security-profile.md — 12 NIST CSF 2.0 outcomes (all six functions), Current Profile filled from the
  fork with a rating and evidence; Target, Priority and Reason left for Naveed.
- governance/notifications/ — draft notices to the regulator (SBP example), the police cybercrime unit and
  affected synthetic customers, each with deadline; marked drafts sent to no one.
- governance/post-mortem.md — blameless structure (timeline, what went well/badly, causes in systems, actions +
  owners); conclusions left for Naveed.
- governance/auditor-questionnaire.md — 15 questions from the regulator's framework, each answered with a link to
  evidence in the fork, or marked no-evidence with its gap.
- governance/incident-timeline-template.md — the shape the drill's timeline.md takes, to fill from the live run.

## Not done here (needs the laptop / sealed lab)
- The timed live drill: Raider reaching a server, Sentinel's first hour, isolating the machine, Velociraptor
  memory/disk capture with chain of custody, the kill switch shown working, timeline exported to timeline.md.
- Velociraptor/TheHive/MISP servers and any live lab command.
