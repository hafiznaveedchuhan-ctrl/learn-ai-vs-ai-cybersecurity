# Shared by the step 14 tests: search Wazuh 5's findings from inside the indexer (nothing is published).
# findings_since <RFC3339 time> <text to look for in the rule title>  -> prints "<@timestamp> <_id> <title>" lines
LAB="$(cd "$(dirname "${BASH_SOURCE[0]}")/../lab" && pwd)"
findings_since() {
  local P; P=$(grep '^WAZUH_INDEXER_ADMIN_PASSWORD=' "$LAB/secrets/wazuh/credentials/indexer.env" | cut -d= -f2-)
  printf '{"size":50,"sort":[{"@timestamp":"asc"}],"query":{"bool":{"filter":[{"range":{"@timestamp":{"gte":"%s"}}},{"match_phrase":{"wazuh.rule.title":"%s"}}]}}}' "$1" "$2" \
  | docker exec -i -e P="$P" valmora-wazuh-indexer sh -c 'curl -sk -u "admin:$P" -H "Content-Type: application/json" "https://localhost:9200/wazuh-findings-v5*/_search" --data-binary @-' \
  | docker exec -i valmora-wazuh-manager /var/wazuh-manager/framework/python/bin/python3 -c '
import json,sys
for h in json.load(sys.stdin).get("hits",{}).get("hits",[]):
    s=h["_source"]; print(s["@timestamp"], h["_id"], s["wazuh"]["rule"]["title"])'
}
# wait_for <seconds> <command...>: retries every 10 s until the command prints something.
wait_for() { local end=$((SECONDS+$1)); shift; local out; while [ $SECONDS -lt $end ]; do out=$("$@" 2>/dev/null) && [ -n "$out" ] && { echo "$out"; return 0; }; sleep 10; done; return 1; }
