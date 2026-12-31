#!/bin/sh
# Management access for this router: one local admin user, SSH only, the login banner from banner.txt.
# lab/up.sh pipes the password in from lab/secrets/<router>-admin.pw, so it is never in this file or in git.
# IOS form: username admin secret ..., ip ssh version 2, line vty 0 4 / transport input ssh / login local.
set -eu
read -r PW
[ -n "$PW" ] || { echo "mgmt.sh: no password on stdin" >&2; exit 1; }
id admin >/dev/null 2>&1 || adduser -D -s /bin/sh admin
echo "admin:$PW" | chpasswd >/dev/null 2>&1
addgroup admin frrvty 2>/dev/null || true
# The login banner (IOS: banner motd / banner login), shown before the password prompt.
cp /etc/frr/banner.txt /etc/issue.net
mkdir -p /etc/ssh/sshd_config.d
cat > /etc/ssh/sshd_config.d/valmora.conf <<CONF
Protocol 2
PermitRootLogin no
PasswordAuthentication yes
KbdInteractiveAuthentication no
PermitEmptyPasswords no
AllowUsers admin
MaxAuthTries 3
LoginGraceTime 30
ClientAliveInterval 300
ClientAliveCountMax 2
Banner /etc/issue.net
Match User admin
    ForceCommand /usr/bin/vtysh
CONF
grep -q '^Include /etc/ssh/sshd_config.d/' /etc/ssh/sshd_config || sed -i '1i Include /etc/ssh/sshd_config.d/*.conf' /etc/ssh/sshd_config
/usr/sbin/sshd -t
pkill -x sshd 2>/dev/null || true
/usr/sbin/sshd
# No Telnet: nothing listens on 23, and the FRR daemons' own vty ports listen on loopback only (daemons: -A 127.0.0.1).
