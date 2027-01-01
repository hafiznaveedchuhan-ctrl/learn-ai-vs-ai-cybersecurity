# endpoints — detection, allowlisting, disk encryption (step 20)

Turn Valmora's staff desktops into endpoints that see and respond. Built on the step-14 Wazuh agent
(`lab/configs/soc/agent-extra.xml` already ships auditd logs + /var/log syscheck); this step adds the
endpoint rules, the audit ruleset, and **role-based application allowlisting** (design call).

| File | What it is |
| --- | --- |
| `auditd.rules` | auditd ruleset: process execution, persistence paths, and credential-file reads — the events the Wazuh agent reads. |
| `agent-endpoint.xml` | ossec.conf block for each desktop: run auditd, watch persistence/startup dirs, report. |
| `allowlist-teller.fapolicyd` | fapolicyd rules, **enforce** mode — fixed-role teller/kiosk desktops. Only approved paths run. |
| `allowlist-poweruser.fapolicyd` | fapolicyd rules, **audit (permissive)** mode — IT/dev desktops. Logs would-block, blocks nothing yet. |
| `disk-encryption-standard.md` | Valmora's full-disk-encryption standard for staff laptops. |

## Design call: enforce by role, audit by role

- **Enforce now** on teller and kiosk desktops: their software is fixed and predictable, and they are the
  exact machine the teller clicked on. `allowlist-teller.fapolicyd` denies anything outside the approved
  set. An attacker's downloaded tool (a new path, an unsigned binary in a temp dir) simply won't execute.
- **Audit first** on power users (IT, developers): they run many tools, so enforcing blind would break
  their day. `allowlist-poweruser.fapolicyd` runs permissive — every would-block is logged
  (`FAPOLICY-WOULD-DENY`), you build the real allowlist from that, then switch to enforce.

This mirrors step 19's observe→enforce, but split by role so the high-value, low-variety desktops are
protected from day one and the varied ones aren't broken.

## Apply (lab)

1. Load `auditd.rules` into `/etc/audit/rules.d/` and `augenrules --load` on each desktop.
2. Add `agent-endpoint.xml` to the agent's ossec.conf (like step 14's agent-extra.xml).
3. Teller desktops: `allowlist-teller.fapolicyd` → `/etc/fapolicyd/rules.d/`, `fapolicyd` enforcing.
   Power-user desktops: `allowlist-poweruser.fapolicyd`, permissive.
4. Reload Wazuh rules (`detections/wazuh/` via the content manager, step 14).
