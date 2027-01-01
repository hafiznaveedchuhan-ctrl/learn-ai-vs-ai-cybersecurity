#!/usr/bin/env bash
# Give service accounts passwords that a Kerberoast can't crack. Lab DC only (see SCOPE.md).
set -euo pipefail

# List accounts that have a Service Principal Name (these are Kerberoastable).
echo "== Accounts with an SPN (Kerberoastable) =="
ldbsearch -H /var/lib/samba/private/sam.ldb '(servicePrincipalName=*)' sAMAccountName servicePrincipalName \
  | grep -E 'sAMAccountName|servicePrincipalName' || echo "(none found)"

echo
echo "For each real service account, set a long random password (30+ chars):"
echo '  NEWPW="$(openssl rand -base64 36)"'
echo '  samba-tool user setpassword SVC --newpassword="$NEWPW"'
echo '  # store $NEWPW only in the lab secret store (lab/secrets, git-ignored), never in the repo or NOTES.'
echo
echo "Better where the app supports it: a group-managed service account (gMSA) so the directory rotates the"
echo "password and no human ever knows it. Then the SPN account has no crackable human-set password at all."
