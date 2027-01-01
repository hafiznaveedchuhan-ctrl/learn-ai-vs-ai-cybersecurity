#!/usr/bin/env bash
# Tier the directory's accounts so one compromise isn't total. Lab Samba DC only (see SCOPE.md).
# Tier 0: domain/forest control (domain controllers, Domain Admins). Used only on Tier-0 hosts.
# Tier 1: servers and their admins.  Tier 2: user desktops and helpdesk.
# Run on the DC. Review every account this lists before you move it.
set -euo pipefail

echo "== Accounts with elevated rights (review these) =="
for g in "Domain Admins" "Enterprise Admins" "Schema Admins" "Administrators" "Server Operators" "Account Operators" "Backup Operators"; do
  echo "--- $g ---"
  samba-tool group listmembers "$g" 2>/dev/null || echo "(group not present)"
done

# Make the tier groups once (idempotent): create only if missing.
for t in "Tier0-Admins" "Tier1-ServerAdmins" "Tier2-Helpdesk"; do
  samba-tool group show "$t" >/dev/null 2>&1 || samba-tool group add "$t"
done

echo
echo "Next, by hand after review:"
echo "  - Give each human a SEPARATE admin account per tier (e.g. karim -> karim.t1), not one account in many groups."
echo "  - Remove day-to-day accounts from 'Domain Admins'; keep only true Tier-0 admins there."
echo "  - Deny Tier-0 accounts interactive logon on Tier-1/Tier-2 hosts (logon-workstation / GPO in Windows; on"
echo "    Samba, restrict via host-based access and never use Tier-0 creds off the DC)."
echo "  - samba-tool user setexpiry --days=0 is NOT how you tier; tiering is about where a credential is used."
