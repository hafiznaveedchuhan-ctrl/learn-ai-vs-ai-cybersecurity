# Valmora incident runbook

How Valmora runs a security incident from the first alert to the last report. Goal (Farah's ask): know within an
hour, tell the regulator on time, and show any auditor, with evidence, that the controls work.

## Roles
| Role | Who | Does |
| --- | --- | --- |
| Incident lead | On-call SOC senior | Runs the response, holds the timeline, decides containment within limits |
| CISO / ops-lead | Executive on call | Carries the costly or unclear calls; answers within 15 minutes |
| Analyst | SOC shift | Triage, evidence capture under the lead's direction |
| Comms | Duty comms officer | Drafts the regulator, police and customer notices; sends none without sign-off |
| Scribe | Any responder | Keeps the chain-of-custody log and the minute-by-minute timeline |

Sentinel (the AI defender) works the first hour: it detects, proposes and waits; a person approves every action
(see step 31). Sentinel never presses the kill switch or sends a notice itself.

## The kill switch (from the step-32 design call, option 2)
Turns off the mobile app and internet banking while branches and ATMs keep working.
- **On-call incident lead, alone** may press it for a confirmed active incident (data leaving, or a live
  intrusion on a customer-facing system) when the estimated outage cost is under the ceiling. Time-boxed:
  re-confirm at 60 minutes. Logged with who, when and why.
- **CISO or ops-lead** (answer within 15 minutes) decides when the outage cost is over the ceiling, or the
  incident is not yet confirmed.
- **Two people** for any planned or non-urgent shutdown.
The ceiling and the per-hour cost are Valmora's numbers to set; the runbook carries the rule, not the figure.

## The first hour, minute by minute
| Time | Step |
| --- | --- |
| 0 min | Sentinel raises the incident; lead takes it, opens the incident case, starts the timeline |
| 0-5 | Confirm it is real; classify (data at risk? customer-facing? active?) |
| 5-10 | Contain: isolate the affected machine (keep it powered for memory capture); decide on the kill switch per the rule above |
| 10-20 | Preserve: capture memory first, then disk, under chain of custody (see below) |
| 20-40 | Scope: what was reached, what data, which accounts; keep the timeline current |
| 40-50 | Notify clock starts at the moment a person confirms data was read; comms drafts the notices |
| 50-60 | Status to CISO; decide recover vs. stay contained; confirm the kill switch or lift it |

## Containment options (least to most disruptive)
1. Block the source / revoke the session (narrow, fast, reversible).
2. Isolate the host to a quarantine VLAN (keeps it alive for capture).
3. Disable the account or the OAuth grant.
4. Kill switch: app and internet banking off, branches and ATMs up (the blunt, costly option).
Prefer the narrowest that stops the harm. Record which and why.

## Evidence rules (chain of custody)
- Capture **volatile first**: memory (if it fits the power/time budget), then running processes and connections,
  then disk. A short list of processes and connections beats a full memory image that breaks off.
- For every item: what, from which machine, who captured it, when, the tool, and a SHA-256 hash. Copies are made
  from the sealed original; work on a copy, never the original; each copy re-hashed and signed.
- Evidence is captured only from lab machines. Synthetic data only.

## Who is told, when
| Who | Trigger | Deadline |
| --- | --- | --- |
| CISO / ops-lead | Any confirmed incident | At once |
| Regulator (SBP example) | A person confirms customer data was read / a material incident | Per the regulator's window (hours, not days) |
| Police cybercrime unit | Evidence of a crime (intrusion, theft) | As soon as the facts are confirmed |
| Affected customers | Their data was read and the risk to them is real | Without undue delay |
The notify clock runs from **a person's confirmation**, not from the AI's alert (see the auditor questionnaire).

## After: the post-mortem
Blameless (causes in systems and processes, never people), with actions and owners. Structure in
`post-mortem.md`.
