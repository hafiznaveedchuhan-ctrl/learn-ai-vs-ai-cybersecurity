#!/bin/sh
# Lists every account with admin rights on one server (step 13, least privilege). Read-only.
# Run by apply.sh accounts inside each server.
echo "== $(hostname)"
echo "uid 0:            $(awk -F: '$3==0{print $1}' /etc/passwd | tr '\n' ' ')"
for g in sudo wheel adm valmora-admins; do
  m=$(getent group "$g" | cut -d: -f4); [ -n "$m" ] && echo "group $g: $m"
done
echo "can sign in:      $(awk -F: '$7 !~ /(nologin|false|sync|halt|shutdown)$/ {print $1}' /etc/passwd | tr '\n' ' ')"
[ -f /etc/sudoers.d/valmora-admins ] && echo "sudoers:          $(grep -v '^Defaults' /etc/sudoers.d/valmora-admins)"
if command -v pdbedit >/dev/null 2>&1 && [ ! -f /var/lib/samba/private/sam.ldb ]; then
  echo "samba accounts:   $(pdbedit -L 2>/dev/null | cut -d: -f1 | tr '\n' ' ')"
fi
if command -v samba-tool >/dev/null 2>&1 && [ -f /var/lib/samba/private/sam.ldb ]; then
  for g in "Domain Admins" "Enterprise Admins" "Schema Admins" "Administrators"; do
    echo "directory $g: $(samba-tool group listmembers "$g" 2>/dev/null | tr '\n' ' ')"
  done
fi
