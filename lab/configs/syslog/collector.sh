#!/bin/sh
# Step 6: the syslog collector, on the radius server (10.66.0.171, management VLAN), until Wazuh takes over in step 14.
# Every router sends to it (router-services.sh). One file per device: /var/log/valmora/<host>.log
# Run by lab/up.sh: docker exec clab-valmora-radius sh /etc/valmora-syslog/collector.sh
set -eu
mkdir -p /var/log/valmora /var/spool/rsyslog
# Debian's rsyslog drops to the user syslog after start-up, so that user must own the folder it writes to.
id syslog >/dev/null 2>&1 && chown syslog:adm /var/log/valmora
cat > /etc/rsyslog.d/valmora-collector.conf <<'CONF'
module(load="imudp")
# Listen only on the management address, never on the other zones.
input(type="imudp" address="10.66.0.171" port="514" ruleset="remote")
template(name="PerHost" type="string" string="/var/log/valmora/%HOSTNAME%.log")
template(name="Line" type="string" string="%timegenerated:::date-rfc3339% %HOSTNAME% %syslogseverity-text% %APP-NAME%: %msg%\n")
ruleset(name="remote") { action(type="omfile" dynaFile="PerHost" template="Line") }
CONF
pkill -x rsyslogd 2>/dev/null || true
rsyslogd
echo "radius: syslog collector listening on 10.66.0.171:514"
