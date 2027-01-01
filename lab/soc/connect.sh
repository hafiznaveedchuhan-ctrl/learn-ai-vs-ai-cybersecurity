#!/usr/bin/env bash
# Step 14: connect every source to Wazuh. Run after lab/up.sh --servers --soc --with ids.
#   - a Wazuh agent on each server and staff desktop (dc1, files, mail, the desktops), enrolled with a one-use
#     token the manager makes and pipes straight in: the token is never written to a file or shown;
#   - auditd on the servers (lab/configs/soc/valmora.rules), read by their agents;
#   - file integrity monitoring on /var/log (lab/configs/soc/agent-extra.xml), for the log-deletion rule;
#   - the routers' syslog: it already lands on radius (step 6); radius's agent ships it to Wazuh;
#   - web (Alpine, no Wazuh 5 agent package): nginx sends its logs by syslog to the same collector.
# Suricata's alerts and Wazuh's Suricata rules are switched on by lab/tools/ids/up.sh (hq-ids agent).
set -euo pipefail
cd "$(dirname "$0")/.."
docker ps --format '{{.Names}}' | grep -qx valmora-wazuh-manager || { echo "Start Wazuh first: lab/up.sh --soc"; exit 1; }
M=valmora-wazuh-manager
have() { docker ps --format '{{.Names}}' | grep -qx "clab-valmora-$1"; }

enrol() {  # <node>
  local c="clab-valmora-$1"
  docker exec "$c" test -x /var/ossec/bin/wazuh-agent-auth 2>/dev/null || { echo "  $1: no Wazuh agent in its image (rebuild: lab/build-images.sh)"; return 1; }
  if ! docker exec "$c" sh -c 'test -s /var/ossec/etc/client.keys'; then
    docker exec "$M" /var/wazuh-manager/bin/wazuh-manager-authd --create-enrollment-token --address 10.67.0.10 --embed-ca --max-uses 1 \
      | docker exec -i "$c" /var/ossec/bin/wazuh-agent-auth >/dev/null || { echo "  $1: enrolment failed"; return 1; }
  fi
  # Our additions once: audit log, live FIM on /var/log. (ossec.conf may hold several <ossec_config> blocks.)
  docker exec "$c" sh -c 'grep -q valmora-step14 /var/ossec/etc/ossec.conf' || {
    { echo "<!-- valmora-step14 -->"; sed 1d configs/soc/agent-extra.xml; } | docker exec -i "$c" sh -c 'cat >> /var/ossec/etc/ossec.conf'; }
  docker exec "$c" /var/ossec/bin/wazuh-control restart >/dev/null 2>&1 || docker exec "$c" /var/ossec/bin/wazuh-control start >/dev/null
  echo "  $1: agent enrolled and running"
}

echo "Agents:"
for s in dc1 files mail; do have "$s" && enrol "$s" || true; done
for d in $(docker ps --filter "label=containerlab=valmora" --filter "label=role=desktop" --format '{{.Names}}' | sed 's/^clab-valmora-//'); do
  [ "$d" = kali ] && continue   # Kali is the attacker: it is watched, never trusted with an agent
  enrol "$d" || true
done

echo "auditd on the servers:"
for s in dc1 files mail; do
  have "$s" || continue
  docker exec -i "clab-valmora-$s" sh -c 'mkdir -p /etc/audit/rules.d && cat > /etc/audit/rules.d/valmora.rules' < configs/soc/valmora.rules
  if docker exec "clab-valmora-$s" sh -c 'pgrep -x auditd >/dev/null || auditd; sleep 1; augenrules --load >/dev/null 2>&1 || auditctl -R /etc/audit/rules.d/valmora.rules >/dev/null'; then
    echo "  $s: auditd running, $(docker exec "clab-valmora-$s" auditctl -l 2>/dev/null | grep -c . ) rules"
  else
    echo "  $s: auditd could not load (the container needs CAP_AUDIT_CONTROL; FIM still catches deletions)"
  fi
done

echo "Routers' syslog (via the collector on radius):"
if have radius; then
  docker exec clab-valmora-radius sh -c 'grep -q /var/log/valmora /var/ossec/etc/ossec.conf 2>/dev/null' || \
    printf '<ossec_config>\n  <localfile>\n    <log_format>syslog</log_format>\n    <location>/var/log/valmora/*.log</location>\n  </localfile>\n</ossec_config>\n' \
    | docker exec -i clab-valmora-radius sh -c 'cat >> /var/ossec/etc/ossec.conf'
  enrol radius || true
fi
if have web; then
  printf 'access_log syslog:server=10.66.0.171:514,tag=web combined;\nerror_log syslog:server=10.66.0.171:514,tag=web warn;\n' \
    | docker exec -i clab-valmora-web sh -c 'cat > /etc/nginx/conf.d/00-valmora-syslog.conf && nginx -t -q && nginx -s reload' \
    && echo "  web: nginx logs by syslog to the collector" || echo "  web: syslog set-up failed"
fi

echo "What Wazuh sees (agents and when each last spoke):"
API=$(grep '^WAZUH_MANAGER_API_PASSWORD=' secrets/wazuh/credentials/manager.env | cut -d= -f2-)
docker exec -e P="$API" "$M" sh -c '
  T=$(curl -sk -u "wazuh:$P" -X POST "https://localhost:55000/security/user/authenticate?raw=true")
  curl -sk "https://localhost:55000/agents?select=name,ip,status,lastKeepAlive&limit=100" -H "Authorization: Bearer $T"' \
  | docker exec -i "$M" /var/wazuh-manager/framework/python/bin/python3 -c '
import json,sys
for a in json.load(sys.stdin)["data"]["affected_items"]:
    print(f"  {a.get(\"name\",\"?\"):12} {a.get(\"ip\",\"\"):15} {a.get(\"status\",\"\"):12} {a.get(\"lastKeepAlive\",\"\")}")'
