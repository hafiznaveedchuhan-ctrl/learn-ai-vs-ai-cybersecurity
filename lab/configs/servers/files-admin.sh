#!/bin/sh
# Finding F-13-01: replaces the file server's default Samba admin password with the generated one.
# Run by apply.sh as: docker exec -i clab-valmora-files sh -c "$(cat files-admin.sh)", the password on stdin.
set -eu
read -r PW
[ ${#PW} -ge 20 ] || { echo "files: refusing a password shorter than 20 characters" >&2; exit 1; }
(printf '%s\n%s\n' "$PW" "$PW") | smbpasswd -s -a admin >/dev/null
touch /var/lib/samba/private/admin-password-set   # files' start.sh no longer sets the default after a restart
echo "files: admin password replaced"
