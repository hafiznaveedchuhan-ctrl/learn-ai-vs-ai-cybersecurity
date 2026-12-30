#!/bin/sh
# Valmora's RADIUS server (FreeRADIUS 3). lab/up.sh pipes in, on stdin:
#   line 1: the shared secret the switches use (NAS secret)
#   then:   "<user> <password>" for each synthetic staff account
# so no secret is ever written in lab/configs/ or in git. IOS form: ios/access.txt.
set -eu
RD=/etc/freeradius/3.0
read -r SECRET
[ -n "$SECRET" ] || { echo "start.sh: no shared secret on stdin" >&2; exit 1; }
umask 077
# The switches (NAS) on the management VLAN, and nobody else.
cat > "$RD/clients.conf" <<CONF
client localhost {
  ipaddr = 127.0.0.1
  secret = $SECRET
  require_message_authenticator = yes
}
client hq-switches {
  ipaddr = 10.66.0.160/27
  secret = $SECRET
  require_message_authenticator = yes
  shortname = hq-switches
}
CONF
# Staff accounts: Cleartext-Password lets PEAP-MSCHAPv2 check them.
: > "$RD/mods-config/files/authorize.valmora"
while read -r user pass; do
  [ -z "$user" ] && continue
  printf '%s Cleartext-Password := "%s"\n\n' "$user" "$pass" >> "$RD/mods-config/files/authorize.valmora"
done
cp "$RD/mods-config/files/authorize.valmora" "$RD/mods-config/files/authorize"
chown -R freerad:freerad "$RD/mods-config/files/authorize" "$RD/clients.conf" 2>/dev/null || true
# Listen on IPv4 only: the management VLAN has no IPv6 (step 2 plan), so the IPv6 listeners are dropped.
awk '/^listen \{/ {blk=$0; inblk=1; next}
     inblk {blk=blk "\n" $0; if ($0 ~ /^\}/) {inblk=0; if (blk !~ /\n[ \t]*ipv6addr/) print blk}; next}
     {print}' "$RD/sites-available/default" > /tmp/default.v4 && cat /tmp/default.v4 > "$RD/sites-available/default"
# PEAP (MSCHAPv2 inside TLS) is the method staff desktops use; the server certificate comes from the package's own CA.
sed -i 's/^\(\s*default_eap_type\s*=\s*\).*/\1peap/' "$RD/mods-available/eap"
# Stop a running server (the image has no pkill), then start it with the new configuration.
for p in /proc/[0-9]*; do [ "$(cat "$p/comm" 2>/dev/null)" = freeradius ] && kill "${p#/proc/}" 2>/dev/null; done
sleep 1
freeradius -C >/dev/null    # check the configuration first
freeradius
echo "radius: $(grep -c Cleartext-Password "$RD/mods-config/files/authorize") staff accounts, NAS 10.66.0.160/27"
