# Step 28 — OTP done right

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | How long should the cooling-off be after a SIM or device change, and what does it block? | (1) 24h, block all new payees + large transfers; (2) 48h, payees added since the change capped (40,000), large transfers held, older payees normal; (3) 1h, large transfers only | **Option 2.** A 48-hour cool-off. During it, a payee added at or after the change is capped at 40,000 and large transfers are held; older payees keep their normal limit. A customer who just bought a new phone can still pay existing payees normally and send small amounts to new ones, so ordinary life continues; but an attacker who swapped the SIM can't drain to a freshly added mule account. A 1h window misses the pattern (the mule payee is often added weeks earlier and only paid after the swap); blocking all new payees for 24h punishes the honest new-phone customer. |

