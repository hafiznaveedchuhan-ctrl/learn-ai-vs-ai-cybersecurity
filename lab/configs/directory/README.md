# directory hardening (Samba AD)

Step 17, instructions 6–7: tiered admin, fixed delegation, strong service-account passwords, and a
Kerberos monitor — on the lab's own Samba Active Directory domain controller only. These are documented
`samba-tool` / LDAP steps; run them from the lab (they need the running DC), never against anything
outside `SCOPE.md`.

| File | What it does |
| --- | --- |
| `tiered-admin.sh` | Separates admin accounts from everyday ones (Tier 0 / Tier 1 / Tier 2) so one compromised desktop login isn't domain admin. |
| `fix-delegation.sh` | Finds and removes unconstrained delegation; shows how to switch a service to constrained delegation instead. |
| `service-accounts.sh` | Gives service accounts long random passwords (and marks them for gMSA where possible), so a Kerberoasted ticket won't crack. |
| `kerberos-monitor.md` | What to log and alert on: service-ticket (TGS) request floods and encryption-type downgrades. |

## Why

Most break-ins end at the directory, where one over-privileged account opens everything. Two flaws do
most of the damage, and both behave the same in Samba and Windows:

- **Unconstrained delegation** lets a service impersonate any user who touches it, toward any other
  service — one compromised host becomes domain-wide. Constrained delegation limits it to named services;
  most services need none at all.
- **A weak service-account password** can be cracked offline after a Kerberoast (any user may request a
  service ticket, then crack it on their own machine, where no lockout applies). A 30+ character random
  password, or a group-managed service account, makes that worthless.

Tiered admin is the structural fix: a Tier-0 (domain admin) credential is never used on a Tier-1 server or
a Tier-2 desktop, so stealing a desktop login can't reach domain admin.
