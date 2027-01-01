# Step 31 — Sentinel on the night shift

## Design call
The question: when the night-shift agent finds an alert that a bank record seems to explain, how sure must it be
before it closes the case on its own?

Options I weighed:
1. Close whenever any record looks related (fast, but closes real incidents that happen to resemble a routine one).
2. Close only on a FULL record match, and keep a never-auto-close list for high-impact categories — money
   movement, an auth/identity takeover, data sent outside, a broken control (audit-log gap), a disabled control.
   High-impact always escalates, even if a record seems to fit.
3. Never close anything at night; escalate every open case to the morning (safe, but buries the real ones under
   routine noise and defeats the point of a night shift).

**Chosen: option 2.** Reason: at a bank the cost of wrongly closing a live incident is far higher than the cost of
asking a person one extra question. A full match (org + host + time window + the right signal) is the bar to
close; anything high-impact escalates regardless; everything else, when no record confirms it, is
`insufficient_evidence` — change nothing, ask one fact. This keeps wrongly-closed incidents at zero while still
clearing the genuinely routine traffic.

