# Step 19 findings

Segmentation and zero trust on Valmora's own lab. Each finding is closed only with all five parts of the
loop: find, attack, fix, prove, detect.

> Prove the attacks from your own lab runs (the Raider drill, `tests/segmentation.sh`) against the lab
> targets in `SCOPE.md` only. The rules, access policy and detection are built here; apply and retest on
> the lab (no Docker in the cloud session).

## F-19-01: Flat reach from a staff desktop to the payments server

- **Find:** the rival bank's exact path — a foothold on a staff desktop could open the payments server,
  because "on the staff VLAN" was treated as enough.
- **Attack:** from a staff desktop, try the payments server by every route (`tests/segmentation.sh`, the
  Raider drill). Record each attempt.
- **Fix:** microsegmentation — only the access proxy may reach payments
  (`lab/configs/firewall/segmentation.nft`, P1/P9/P10), rolled out observe→enforce (`observe.nft` first).
- **Prove:** `tests/segmentation.sh` → `evidence/segmentation.txt`: staff→payments blocked, proxy→payments
  reached, business flows still work.
- **Detect:** `detections/wazuh/lateral-movement-t1021.json` fires on `SEG-DENY-PAY`.
- **Status:** Open until the lab apply + test run are attached.

## F-19-02: Network location trusted instead of identity and device

- **Find:** anyone on the right VLAN could reach a protected service; no check of who or what device.
- **Attack:** an analyst (not an approver), and an unmanaged device, reach payments on the flat network.
- **Fix:** identity-aware access (`lab/configs/access/`) — an approver/CISO Better Auth session **and** a
  managed-device certificate, enforced by the proxy; default deny. Network location is not a factor.
- **Prove:** approver on a managed device → 200; analyst on the same network → 403; unmanaged device → 403;
  straight to 10.66.0.44 → dropped by the firewall (P1).
- **Detect:** the proxy logs every deny; the firewall logs any bypass attempt (same rule as F-19-01).
- **Status:** Open until the lab proxy run is attached.

## F-19-03: No alert when a host tries to cross a boundary

- **Find:** a blocked cross-zone attempt was silent — the attack was stopped but unseen.
- **Fix/Detect:** `detections/wazuh/lateral-movement-t1021.json` (ATT&CK TA0008 / T1021) raises a Sentinel
  case on a logged cross-zone drop toward a server or management zone.
- **Prove:** repeat one blocked move; show the alert and the Sentinel case.
- **Status:** Open until the alert screenshot / case is attached.
