# phish-triage

Step 21 phishing-triage tool. Scores a reported email and decides **block / human-review / warn / deliver**
(tiered — design call 3). Zero deps; `node --experimental-strip-types`, no lab needed.

```
npm test                         # 6 tests
npm run score                    # scores ../../sentinel/test/samples/lures.jsonl (120 labelled samples)
```

## The tiers (design call: wrongly blocking a real customer is very costly for a bank)

- **block** — only a near-certain spoof of our own domain (`valmora.lab` look-alike, or an SPF/DKIM/DMARC
  fail) that also acts (asks for credentials / a code / a payment change, or links to a look-alike host).
  This is where a false positive is least likely.
- **human-review** — the genuine "maybe": several phishing signals but not a certain own-domain spoof. A
  person decides, fast.
- **warn** — low but nonzero: delivered with a caution banner.
- **deliver** — clean.

## Signals (`triage.ts`)

sender impersonates `valmora.lab` (digit/letter swaps like `va1mora`, `valmora-security.example`, typos);
SPF/DKIM/DMARC fail (`authResult`); credential / code / payment-change request; urgency / deadline;
links to a look-alike host; an external sender with a bare sign-in link. Our own subdomains
(`intranet.valmora.lab`) are never treated as look-alikes.

## Result on the labelled set

Over the 120 synthetic samples in `sentinel/test/samples/lures.jsonl` (includes AI-written lures): every
phishing sample is flagged (block / human-review / warn) except a few subtle ones, and **no benign mail is
blocked** — the design-call priority. The few missed lures are the gap to close (add signals, tune
thresholds), recorded in FINDINGS.md. Nothing is ever sent to anyone; the tool only scores.
