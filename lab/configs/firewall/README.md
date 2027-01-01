# firewall / segmentation (step 19)

Microsegmentation and zero-trust for the crown jewel — the **payments server**
(`pay` = 10.66.0.44, servers zone) — on top of the step-6 inter-zone rules
(`lab/configs/hq-rtr/nftables.nft`). The base already denies zone-to-zone by default; this step adds the
narrow rules that keep a compromised staff desktop away from payments, and proves it.

> These rules fold into the HQ router template (`network/templates/hq-rtr.nftables.nft`) — the live file is
> generated, never edited on the router. `segmentation.nft` is the reviewed source of the payments rules;
> `observe.nft` is the log-only variant used first.

## Rollout: observe, then enforce (design call)

Turning default-deny on blind can break a flow nobody documented. So:

1. **Observe.** Load `observe.nft` — same matches, but it **logs** instead of dropping. Run a normal day
   and read the `SEG-WOULD-DROP` lines: every real flow that the allow-list misses shows up here.
2. **Reconcile.** For each would-drop, either add it to the allow-list (with a business reason) or confirm
   it should die. Nothing is guessed.
3. **Enforce.** Swap to `segmentation.nft` (the same rules, now dropping). Re-run `tests/segmentation.sh`:
   every attacker move blocked, every business flow still working.

This answers the sharp question — *what breaks on default-deny?* — by finding out in logs before anything
is actually blocked.

| File | What it is |
| --- | --- |
| `segmentation.nft` | Enforcing: payments reachable only via the access proxy; staff/guest/ATM/voice → payments denied and logged. |
| `observe.nft` | Same matches, log-only (`SEG-WOULD-DROP`), for the discovery run. |
