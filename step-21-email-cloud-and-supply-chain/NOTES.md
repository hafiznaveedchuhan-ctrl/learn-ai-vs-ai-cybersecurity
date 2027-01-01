# Step 21 notes: Email, Cloud and Supply Chain

Live: https://sentinel-step-NN.<your-subdomain>.workers.dev/mcp   (from step 10)
Lab: lab/up.sh --with phish · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___
Defence video: ___

Done when: mail claiming to be from valmora.lab fails authentication unless genuine; the triage tool ranks the labelled lures well with no real mail blocked; a committed secret is blocked and a leaked one found; cloud keys can do only their job; and a vulnerable dependency and base image are found and fixed.

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | What does the phishing triage do with a "maybe": block, warn, or send to a human? (design call) | 1: aggressive block (low threshold). 2: never auto-block — warn + human review only. 3: tiered — auto-block only a near-certain own-domain spoof, send the "maybe" to a human, warn on low risk. | Me | 3. For a bank, wrongly blocking a real customer email is very costly (they can't reach us), so the bar to BLOCK is high — only a near-certain spoof of our own domain. The genuine "maybe" goes to a human fast, low risk is delivered with a warning. | ___ |

## Scope of this session

Built the defensive parts here: SPF/DKIM/DMARC records and rollout for valmora.lab, the phishing-triage tool
(TypeScript, scored on the labelled set), the gitleaks pre-commit check and config, the least-privilege key
policy, the supply-chain scan config (gitleaks/Trivy/OSV), and one mail-auth-fail detection. The live runs
need the lab / real tools and aren't done here (no Docker): the GoPhish campaign (instruction 5), the
planted vulnerable package and base-image scan (instruction 8), the AI-closed header check (instruction 11).
Instruction 9 (Go triage) is optional. Instruction 10 (the Raider drill) is not done: Raider, the autonomous
attack agent, was not built.

## What I did and how to repeat it

- **Mail auth (`lab/configs/mail/`):** `dns-records.md` (SPF `-all`, DKIM selector, DMARC `p=none` with
  strict alignment and reporting), `dmarc-rollout.md` (monitor → quarantine → reject), `README.md`.
- **Triage (`tools/phish-triage/`):** `triage.ts` scores sender impersonation, SPF/DKIM/DMARC result,
  credential/code/payment-change asks, urgency, look-alike links; tiers block / human-review / warn /
  deliver per the design call. `run.ts` scores the labelled set; `fixtures/` + `phish-triage.test.ts`
  (6 tests). Run: `npm test`, `npm run score`.
- **Supply chain (`lab/configs/supply-chain/`):** `.gitleaks.toml`, `pre-commit-gitleaks.sh` (blocks a
  commit with a secret), `least-privilege-keys.md`, `scan.sh` (gitleaks + OSV + Trivy → evidence/).
- **Detection (`detections/wazuh/`):** `mail-auth-fail-t1566.json` (inbound auth fail for valmora.lab).
- To repeat: publish the DNS records, sign with DKIM on the mail server, send a genuine and a spoofed mail;
  `npm test` and `npm run score` for the triage tool; install the pre-commit hook and try to commit a
  planted key; run `scan.sh` on a repo with a planted vulnerable package; reload the Wazuh rule.

## Why each choice is the fix

- **SPF + DKIM + DMARC:** authentication stops others sending as valmora.lab; DMARC tells receivers to
  reject the forgeries, once monitor reports show no legitimate source still failing.
- **Tiered triage:** blocks only where a false positive is least likely (a near-certain own-domain spoof),
  so a real customer email is not lost; the genuine "maybe" reaches a human fast.
- **gitleaks pre-commit + rotate:** the cheapest place to stop a secret is before it lands; once committed
  it's leaked, so rotate — removal doesn't un-leak it.
- **Least-privilege keys:** a key scoped to one bucket/action turns a leak into a small problem, not an
  account takeover.
- **Scan the supply chain:** Trivy/OSV find the known-vulnerable dependency or image so it's fixed before it
  ships, not after it's exploited.

## Result on the labelled set

`npm run score` over `sentinel/test/samples/lures.jsonl` (120 synthetic samples, 60 phishing / 60 benign,
includes AI-written lures):

```
decisions: { block: 37, 'human-review': 14, warn: 6, deliver: 63 }
phishing caught (flagged): 57, missed (delivered): 3
benign wrongly BLOCKED: 0
```

95% of phishing flagged, no real mail blocked — the design-call priority. The 3 missed lures are the gap.

## Drill

<where there is one: the plan you approved, time to detect, time to contain, what Raider, Sentinel or your agent missed>

## AI-closed check

<where there is one: what you ran, what you found, how long it took; no AI help>

## What was stopped

<Claude Code: any block the scope guard raised, and what you did. OpenCode: any command you refused because of its target. Or "none">

## Practice

Practice: _ of 10 (...)
Missed: ...

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
