#!/bin/sh
# One synthetic admin per server, signing in with an SSH key AND a one-time code (step 13, CIS 5.1 + MFA).
# Run by apply.sh as: docker exec -i clab-valmora-<server> sh -c "$(cat admin-mfa.sh)" admin-mfa.sh <admin>
# stdin: line 1 the admin's public key, line 2 the TOTP secret in hex (from lab/secrets/, never in a file here).
set -eu
ADMIN="$1"
read -r PUBKEY; read -r TOTP
getent group valmora-admins >/dev/null || groupadd valmora-admins
id "$ADMIN" >/dev/null 2>&1 || useradd -m -s /bin/bash -G valmora-admins "$ADMIN"
passwd -l "$ADMIN" >/dev/null   # no password at all: a key and a code, nothing to guess
install -d -m 700 -o "$ADMIN" -g "$ADMIN" "/home/$ADMIN/.ssh"
printf '%s\n' "$PUBKEY" > "/home/$ADMIN/.ssh/authorized_keys"
chown "$ADMIN:$ADMIN" "/home/$ADMIN/.ssh/authorized_keys"; chmod 600 "/home/$ADMIN/.ssh/authorized_keys"
# The code: TOTP, 30 seconds, 6 digits (RFC 6238), checked by pam_oath. The secret file is root-only.
umask 077
grep -v "[[:space:]]$ADMIN[[:space:]]" /etc/users.oath 2>/dev/null > /etc/users.oath.new || true
printf 'HOTP/T30/6\t%s\t-\t%s\n' "$ADMIN" "$TOTP" >> /etc/users.oath.new
mv /etc/users.oath.new /etc/users.oath; chmod 600 /etc/users.oath
# SSH: the key is checked by sshd (publickey), then PAM asks only for the code (keyboard-interactive). No password prompt.
cat > /etc/pam.d/sshd <<'PAM'
# Step 13: after the SSH key, a one-time code. Failures count towards the lockout (pam_faillock).
auth     required   pam_faillock.so preauth
auth     [success=1 default=ignore] pam_oath.so usersfile=/etc/users.oath window=3 digits=6
auth     [default=die] pam_faillock.so authfail
auth     required   pam_permit.so
account  required   pam_nologin.so
@include common-account
session  required   pam_loginuid.so
@include common-session
PAM
# sudo for admins asks for a fresh code too, and is logged.
cat > /etc/pam.d/sudo <<'PAM'
auth     required   pam_oath.so usersfile=/etc/users.oath window=3 digits=6
@include common-account
@include common-session-noninteractive
PAM
printf '%%valmora-admins ALL=(ALL:ALL) ALL\nDefaults logfile=/var/log/sudo.log\n' > /etc/sudoers.d/valmora-admins
chmod 440 /etc/sudoers.d/valmora-admins
echo "$(hostname): admin $ADMIN ready (key + one-time code)"
