# Identity-aware access to the payments server (step 19)

Segmentation gets an attacker off the payments network; zero trust stops them even when they reach the
front door. The payments server (`pay` = 10.66.0.44) is reachable only through an **access proxy**
(`pay-proxy` = 10.66.0.46). The proxy checks, on every request, **who** you are and **what device** you
are on — being on the staff VLAN is not enough.

A request reaches payments only if all three hold:

1. **Identity:** a valid Better Auth session (from step 11) whose role is **approver** or **CISO**. An
   analyst is refused even from the same desktop.
2. **Device:** the request carries the managed-device marker (a client certificate or a device header the
   proxy trusts, issued only to enrolled laptops). An unmanaged machine is refused.
3. **Path:** it arrives via the proxy. The firewall (`lab/configs/firewall/segmentation.nft`, rule P1)
   drops anything to payments that did not come from the proxy.

| File | What it is |
| --- | --- |
| `payments.access-policy.json` | The policy as config: the allow rule (approver/CISO + managed device) and the default deny. Model it on Cloudflare Access; the lab proxy enforces the same fields. |
| `pay-proxy.conf` | The lab reverse proxy (nginx) that checks the session and the device marker before it forwards to payments. |

## Prove it

- An **approver** on a **managed** device → reaches payments (200).
- An **analyst** on the same network → refused (403), even though the network path is identical.
- An approver on an **unmanaged** device → refused (403).
- Anything **straight to 10.66.0.44** bypassing the proxy → dropped by the firewall (P1), logged `SEG-DENY-PAY`.
