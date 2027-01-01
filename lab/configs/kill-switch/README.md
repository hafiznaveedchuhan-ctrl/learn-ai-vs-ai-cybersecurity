# Kill switch (step 32)

Turns off the customer-facing app and internet banking while branches and ATMs keep working, per the step-32
design call (option 2): the on-call incident lead may press it alone for a confirmed active incident under a cost
ceiling; above that, or when unconfirmed, the CISO/ops-lead decides within 15 minutes; a planned shutdown takes
two people.

- `kill-switch.sh "<reason>" [pressed_by]` — adds edge deny rules for `app.valmora.lab` and `online.valmora.lab`,
  leaves `branch-core` and `atm-switch` running, logs who and why.
- `restore.sh "<reason>" [lifted_by]` — removes those deny rules and logs the lift.

Lab only (sealed Valmora network). It adds and removes firewall rules; it deletes no data. Show it working on the
laptop with `lab/up.sh`: press it, confirm the app is unreachable and a branch transaction still succeeds, then
lift it. The per-hour cost and the cost ceiling are Valmora's to set.
