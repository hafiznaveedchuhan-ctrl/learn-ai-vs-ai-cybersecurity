#!/bin/sh
# Hardens one Valmora server (step 13). Run by lab/configs/servers/apply.sh as:
#   docker exec clab-valmora-<server> sh -c "$(cat harden.sh)" harden.sh <server>   (after copying its ports.conf lines to /tmp)
# The design call's three changes come first, then SSH and the smaller CIS items:
#   1. password policy and account lockout   2. host firewall, default deny   3. services no one asked for removed
set -eu
NAME="$1"
RULES=/tmp/valmora-ports.conf   # apply.sh copies this server's ports.conf lines here first
is_debian() { [ -f /etc/debian_version ]; }

# ---------- 1. Password policy and lockout ----------
if is_debian; then
  cat > /etc/security/pwquality.conf <<'PW'
# CIS 5.3.3: at least 14 characters, four kinds of character, no more than 3 repeats, no user name.
minlen = 14
minclass = 4
maxrepeat = 3
usercheck = 1
enforce_for_root
PW
  cat > /etc/security/faillock.conf <<'FL'
# CIS 5.3.3.1: 5 wrong passwords lock the account for 15 minutes, root included.
deny = 5
unlock_time = 900
fail_interval = 900
even_deny_root
audit
FL
  # pam_faillock around pam_unix (Debian ships no pam-auth-update profile for it). pam_unix's "success=1" jumps over
  # pam_deny; with authfail added after it, the jump must be 2, or every good password would land on pam_deny.
  if ! grep -q pam_faillock /etc/pam.d/common-auth; then
    sed -i 's/^auth\(\s*\)\[success=1 default=ignore\]\(\s*pam_unix\.so.*\)$/auth\trequired\t\t\tpam_faillock.so preauth\nauth\1[success=2 default=ignore]\2\nauth\t[default=die]\t\t\tpam_faillock.so authfail/' /etc/pam.d/common-auth
    grep -q pam_faillock /etc/pam.d/common-auth || { echo "$NAME: common-auth has an unexpected shape; lockout not added" >&2; exit 1; }
    grep -q 'pam_faillock.so authsucc' /etc/pam.d/common-account || echo 'account required pam_faillock.so' >> /etc/pam.d/common-account
  fi
  grep -q pam_pwquality /etc/pam.d/common-password || \
    sed -i 's/^\(password\s.*pam_unix\.so.*\)$/password\trequisite\t\t\tpam_pwquality.so retry=3\n\1/' /etc/pam.d/common-password
  # Password ageing for new accounts (CIS 5.4.1), and a stricter default umask.
  sed -i 's/^PASS_MAX_DAYS.*/PASS_MAX_DAYS\t365/; s/^PASS_MIN_DAYS.*/PASS_MIN_DAYS\t1/; s/^UMASK.*/UMASK\t\t027/' /etc/login.defs
fi

# ---------- 2. Host firewall: default deny in, only this server's own ports ----------
{
  echo 'flush ruleset'
  echo 'table inet valmora {'
  echo '  chain input {'
  echo '    type filter hook input priority 0; policy drop;'
  echo '    iif lo accept'
  echo '    ct state established,related accept'
  echo '    ct state invalid drop'
  echo '    ip protocol icmp icmp type { echo-request, destination-unreachable, time-exceeded } accept'
  while read -r srv proto ports from; do
    case "$srv" in ''|\#*) continue ;; esac
    [ "$srv" = "$NAME" ] || continue
    if [ "$from" = "0.0.0.0/0" ]; then src=""; else src="ip saddr $from "; fi
    echo "    ${src}$proto dport { $ports } accept"
  done < "$RULES"
  echo '    counter log prefix "valmora-fw-drop " level info drop'
  echo '  }'
  echo '}'
} > /etc/nftables.conf
nft -f /etc/nftables.conf

# ---------- 3. Services no one asked for ----------
case "$NAME" in
  files)
    # The file server: SMB over 445 only (no NetBIOS on 139), no printing, no guest access, SMB2 or newer, signing required.
    sed -i '/^   map to guest/d; /^   guest ok/d; /^   smb ports/d; /^   load printers/d; /^   disable spoolss/d; /^   server min protocol/d; /^   server signing/d' /etc/samba/smb.conf
    sed -i 's/^\[global\]$/[global]\n   map to guest = Never\n   smb ports = 445\n   load printers = no\n   disable spoolss = yes\n   server min protocol = SMB2_10\n   server signing = mandatory/' /etc/samba/smb.conf
    sed -i 's/^\[shared\]$/[shared]\n   guest ok = no\n   valid users = @valmora-staff admin/' /etc/samba/smb.conf
    getent group valmora-staff >/dev/null || groupadd valmora-staff
    usermod -s /usr/sbin/nologin admin 2>/dev/null || true   # a Samba account only: no shell on the server
    smbcontrol smbd reload-config >/dev/null 2>&1 || true ;;
  mail)
    # Mail: IMAP over TLS only (993; plain IMAP on 143 sends passwords in clear text, and no POP3),
    # and Postfix doesn't say what it is or relay for anyone outside the lab.
    printf 'protocols = imap\nservice imap-login {\n  inet_listener imap {\n    port = 0\n  }\n}\n' > /etc/dovecot/conf.d/99-valmora.conf
    postconf -e 'smtpd_banner = $myhostname ESMTP' 'disable_vrfy_command = yes' 'inet_interfaces = all' \
      'mynetworks = 127.0.0.0/8 10.66.0.0/16' 'smtpd_relay_restrictions = permit_mynetworks, reject_unauth_destination'
    # Mailbox users read mail over IMAP; none of them needs a shell on the server (least privilege).
    for u in $(awk -F: '$3>=1000 && $3<60000 {print $1}' /etc/passwd); do
      id -nG "$u" | grep -qw valmora-admins || usermod -s /usr/sbin/nologin "$u"
    done
    doveadm reload >/dev/null 2>&1 || true; postfix reload >/dev/null 2>&1 || true ;;
  web)
    # nginx: don't print its version in headers and error pages.
    grep -q server_tokens /etc/nginx/nginx.conf || sed -i 's/^http {/http {\n    server_tokens off;/' /etc/nginx/nginx.conf
    nginx -s reload ;;
esac

# ---------- SSH: key-only, no root, admins need a second factor (admin-mfa.sh) ----------
if [ -x /usr/sbin/sshd ]; then
  mkdir -p /run/sshd /etc/ssh/sshd_config.d
  cat > /etc/ssh/sshd_config.d/10-valmora.conf <<'SSH'
# Step 13: CIS 5.1 for SSH.
PermitRootLogin no
PasswordAuthentication no
PermitEmptyPasswords no
KbdInteractiveAuthentication yes
UsePAM yes
AuthenticationMethods publickey,keyboard-interactive
AllowGroups valmora-admins
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
AllowTcpForwarding no
AllowAgentForwarding no
ClientAliveInterval 300
ClientAliveCountMax 1
LogLevel VERBOSE
Banner /etc/issue.net
SSH
  printf 'Valmora Bank practice lab. Authorised admins only; every session is logged.\n' > /etc/issue.net
  getent group valmora-admins >/dev/null || groupadd valmora-admins
  [ -f /etc/ssh/ssh_host_ed25519_key ] || ssh-keygen -A >/dev/null
  sshd -t
  if [ -f /run/sshd.pid ] && kill -0 "$(cat /run/sshd.pid)" 2>/dev/null; then kill -HUP "$(cat /run/sshd.pid)"; else /usr/sbin/sshd; fi
fi

# ---------- Smaller CIS items: kernel network settings, core dumps, banners, file permissions ----------
if is_debian; then
  cat > /etc/sysctl.d/90-valmora.conf <<'SC'
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.all.log_martians = 1
net.ipv4.tcp_syncookies = 1
net.ipv4.icmp_echo_ignore_broadcasts = 1
fs.suid_dumpable = 0
SC
  sysctl -q -p /etc/sysctl.d/90-valmora.conf 2>/dev/null || true   # some keys are read-only inside a container
  printf '* hard core 0\n' > /etc/security/limits.d/90-valmora.conf
  printf 'Valmora Bank practice lab. Authorised use only.\n' > /etc/issue
  chmod 600 /etc/ssh/sshd_config /etc/crontab 2>/dev/null || true
  chmod 640 /etc/shadow 2>/dev/null || true
else
  # Alpine (web): a legal banner, a stricter default umask, and the system logger running.
  printf 'Valmora Bank practice lab. Authorised use only.\n' > /etc/issue
  printf 'umask 027\n' > /etc/profile.d/valmora-umask.sh
  pgrep syslogd >/dev/null 2>&1 || syslogd
fi
echo "$NAME: hardened"
