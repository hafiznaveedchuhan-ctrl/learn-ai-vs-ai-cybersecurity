# DMARC rollout: monitor → quarantine → reject

Never start at reject — you will bounce your own legitimate mail (a newsletter sender, a ticketing system)
until every source is SPF/DKIM-aligned. Tighten in stages, reading the reports each time.

1. **p=none (monitor), week 1–2.** Collect `rua` aggregate reports. List every source sending as
   valmora.lab. Add the legitimate ones to SPF and get them DKIM-signing.
2. **p=quarantine; pct=25 → 100, week 3–4.** Failing mail goes to spam, not lost. Watch for a legitimate
   source you missed; fix it before raising `pct`.
3. **p=reject, once reports are clean.** Failing mail is refused outright — a spoof of valmora.lab can no
   longer reach anyone.

Move to the next stage only when the reports show no legitimate source still failing. For a bank, a bounced
real customer or partner mail is costly, so each step waits for clean reports — the same caution as the
phishing triage's high bar to block.
