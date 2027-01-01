#!/usr/bin/env bash
# Find and remove unconstrained delegation in the lab Samba directory. Lab DC only (see SCOPE.md).
set -euo pipefail

# userAccountControl bit 0x80000 (TRUSTED_FOR_DELEGATION) = unconstrained delegation.
echo "== Accounts trusted for UNCONSTRAINED delegation (should be none but the DCs) =="
samba-tool domain exportkeytab /dev/null >/dev/null 2>&1 || true
ldbsearch -H /var/lib/samba/private/sam.ldb \
  '(userAccountControl:1.2.840.113556.1.4.803:=524288)' sAMAccountName userAccountControl \
  | grep -E 'sAMAccountName|userAccountControl' || echo "(none found)"

echo
echo "To fix one (replace SVC):"
echo "  # remove the unconstrained-delegation bit"
echo "  samba-tool user show SVC --attributes=userAccountControl"
echo "  # if the service genuinely needs delegation, use CONSTRAINED delegation to named SPNs only:"
echo "  #   set msDS-AllowedToDelegateTo to the exact target SPNs, and clear TRUSTED_FOR_DELEGATION."
echo "  # Most services need NO delegation — remove it entirely."
echo
echo "Also check resource-based constrained delegation (msDS-AllowedToActOnBehalfOfOtherIdentity) on servers:"
ldbsearch -H /var/lib/samba/private/sam.ldb \
  '(msDS-AllowedToActOnBehalfOfOtherIdentity=*)' sAMAccountName 2>/dev/null \
  | grep -E 'sAMAccountName' || echo "(none found)"
