# Step 29 — account takeover and money mules

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | How long does a new payee wait, and which transfers go to hold-and-review? | (1) strict: 24h wait, hold on ANY one signal (new payee / new device / high velocity / large amount) — catches most but delays many honest customers and drowns the two reviewers; (2) combine signals: 24h wait, hold only when TWO signals combine (new payee + risky login, or new payee + large amount, or impossible-travel/high-velocity) — catches the takeover (its signals stack) while one honest new payee from the usual phone is not delayed; (3) light: 1h wait, hold only large transfers to new payees — fewest honest delays but misses slow mule fan-out | **Option 2.** A new payee waits 24 hours; a transfer is held only when at least two risk signals are present. A takeover account stacks signals (new device, OTP relayed, new payee, fast large transfers), so every attack transfer is held; an honest customer paying one new payee from their usual phone shows only one signal and is not delayed. On the replay this holds all 105 attack transfers with 0 honest transfers held, which keeps the reviewers (a daily cap) from drowning — the real risk with option 1. Option 3's 1-hour wait and large-only rule would let a slow fan-out of small transfers through. |

