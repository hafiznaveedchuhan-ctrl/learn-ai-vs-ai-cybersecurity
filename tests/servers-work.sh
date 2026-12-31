#!/usr/bin/env bash
# Step 13: hardening didn't break the servers' real jobs, and the lockout works. Runs inside the lab, each check from
# a machine the zone rules let reach that service: SMB and the web page from a staff desktop, IMAPS from the servers VLAN.
#   - staff still read mail over IMAPS; the files admin reaches the share with the generated password; the web page loads
#   - 5 wrong passwords lock a mailbox account: the right password is refused until the lock is lifted
set -uo pipefail
P="${LAB_PREFIX:-clab-valmora-}"; STAFF="${P}hq-staff1"; INSIDE="${P}files"
SECRETS="$(cd "$(dirname "$0")/../lab/secrets" && pwd)"
fail=0
ok() { echo "ok    $1"; }; bad() { echo "FAIL  $1"; fail=1; }
imap() { docker exec "$INSIDE" curl -sk --max-time 40 -u "$1:$2" imaps://10.66.0.43/ >/dev/null 2>&1; }
# The mail image's synthetic staff accounts (lab/images/mail/start.sh): made-up people, practice passwords.
imap staff01 Synthetic-staff01-2027 && ok "mail: staff01 reads mail over IMAPS" || bad "mail: staff01 can't read mail"
docker exec -i "$STAFF" sh -c 'read -r pw; smbclient //10.66.0.41/shared -U "admin%$pw" -c ls' < "$SECRETS/files-admin.pw" >/dev/null 2>&1 \
  && ok "files: admin reaches the share with the generated password" || bad "files: admin can't reach the share"
docker exec "$STAFF" curl -s --max-time 6 -o /dev/null -w '%{http_code}' http://10.66.0.42/ | grep -q 200 \
  && ok "web: the front page loads" || bad "web: the front page doesn't load"
# Lockout (design call, change 1): staff40 gets 5 wrong passwords, then the right one.
docker exec "${P}mail" faillock --user staff40 --reset
for i in 1 2 3 4 5; do imap staff40 "Wrong-$i-guess-2027" ; done
# Dovecot slows each failed sign-in down, so the long timeout above: a refusal must be a refusal, not a timeout.
n=$(docker exec "${P}mail" faillock --user staff40 | grep -c ' V$')
[ "$n" -ge 5 ] && ok "mail: 5 failures recorded for staff40 ($n)" || bad "mail: only $n failures recorded for staff40"
imap staff40 Synthetic-staff40-2027 && bad "mail: staff40 still signs in after 5 wrong passwords (no lockout)" \
  || { docker exec "${P}mail" grep -q 'user=<staff40>.*auth failed\|auth_failed.*user=<staff40>' /var/log/mail.log \
       && ok "mail: staff40's right password is refused while locked" || bad "mail: staff40 refused, but not by the lockout"; }
docker exec "${P}mail" faillock --user staff40 --reset
imap staff40 Synthetic-staff40-2027 && ok "mail: staff40 signs in again once the lock is lifted" || bad "mail: staff40 still locked after reset"
[ $fail -eq 0 ] && echo "PASS: servers still do their jobs, and the lockout works" || echo "FAILED"
exit $fail
