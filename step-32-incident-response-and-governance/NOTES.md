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

