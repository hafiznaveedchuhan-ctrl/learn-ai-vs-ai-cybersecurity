# Step 19 notes: Segmentation and Zero Trust

Live: https://sentinel-step-NN.<your-subdomain>.workers.dev/mcp   (from step 10)
Lab: lab/up.sh --servers · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: from a compromised staff desktop no path reaches payments; every allowed flow has a business reason; the cross-zone test proves it; and a boundary-crossing attempt raises an alert.

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | Which flows between zones does Valmora need, and what is the default? (design call) | 1: default-deny big-bang — allow-list on everywhere at once. 2: default-deny, but observe (log-only) first to discover real flows, then enforce. 3: default-allow, block only known-bad. | Me | 2. Default-deny is the end state, but turning it on blind can break an undocumented flow with no warning. Running the same rules log-only first (SEG-WOULD-DROP) surfaces every real flow safely; then enforce. Option 3 isn't real segmentation — a novel attacker path stays open. | ___ |

## Scope of this session

Built the defensive parts here: the payments microsegmentation rules (enforce + observe),
identity-aware access config for the payments server, the attacker cross-zone test, and the
lateral-movement detection. The live apply + the Raider drill (instruction 6) need the lab running — this
cloud session has no Docker. Instruction 6 (Raider) is not done: Raider, the autonomous attack agent, was
not built.

## What I did and how to repeat it

- **Firewall (`lab/configs/firewall/`):** `segmentation.nft` (enforcing — only the access proxy reaches
  payments 10.66.0.44; staff/guest/ATM/voice → payments denied and logged `SEG-DENY-PAY`; payments has no
  outward reach) and `observe.nft` (same matches, log-only `SEG-WOULD-DROP` for the discovery run). Folds
  into the hq-rtr template above the base D1 deny. README has the observe→enforce rollout.
- **Access (`lab/configs/access/`):** `payments.access-policy.json` (Cloudflare-Access-style policy:
  approver/CISO session + managed device, default deny) and `pay-proxy.conf` (nginx reverse proxy — mutual
  TLS for the device check, Better Auth subrequest for identity). Proves approver-on-managed reaches,
  analyst and unmanaged refused, direct-to-payments dropped.
- **Test (`tests/segmentation.sh`):** the attacker's cross-zone matrix → `evidence/segmentation.txt`.
- **Detection (`detections/wazuh/lateral-movement-t1021.json`):** ATT&CK TA0008 / T1021 on a cross-zone
  drop toward a server/management zone.

## Why each choice is the fix

- **Microsegmentation, not just a VLAN:** a single door (the proxy) to payments means a compromised
  desktop has nowhere to go — the step-6 zones kept attackers out of the zone; this keeps them off the one
  server that matters.
- **Zero trust over network location:** identity + device checked every request, so being on the staff
  VLAN buys nothing — the rival bank's whole path was "own a desktop, walk to payments".
- **Observe before enforce:** finds what would break in logs, so default-deny never blind-sides a real
  flow.

## Findings

F-19-01 flat reach to payments, F-19-02 location trusted over identity/device, F-19-03 no boundary alert.
See FINDINGS.md; each Open until the lab apply/test/alert evidence is attached.

## Drill

___ (instruction 6 Raider drill — not run)

## AI-closed check

___

## What was stopped

___

## Practice

Practice: ___
Missed: ___

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
