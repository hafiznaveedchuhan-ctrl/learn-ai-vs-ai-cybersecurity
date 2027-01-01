#!/usr/bin/env bash
# Step 14: load Valmora's own detection rules (detections/wazuh/*.json) into Wazuh 5 and promote them to the
# Custom space: a custom integration "valmora-lab" in Draft, each rule under it, then Draft -> Test -> Custom.
# Uses the indexer's content manager API from inside the indexer container (nothing is published).
set -euo pipefail
cd "$(dirname "$0")/.."
docker ps --format '{{.Names}}' | grep -qx valmora-wazuh-indexer || { echo "Start Wazuh first: lab/up.sh --soc"; exit 1; }
P=$(grep '^WAZUH_INDEXER_ADMIN_PASSWORD=' secrets/wazuh/credentials/indexer.env | cut -d= -f2-)
api() { docker exec -i -e P="$P" valmora-wazuh-indexer sh -c "curl -sk -u \"admin:\$P\" -H 'Content-Type: application/json' -X $1 https://localhost:9200$2 --data-binary @-"; }
py() { docker exec -i valmora-wazuh-manager /var/wazuh-manager/framework/python/bin/python3 -c "$1"; }

R=$(api POST /_plugins/_content_manager/integrations <<'JSON'
{"resource": {"metadata": {"title": "valmora-lab", "author": "Valmora SOC (step 14)",
 "description": "Valmora's own detection rules: reconnaissance and log tampering."}, "category": "security", "enabled": true}}
JSON
)
INT=$(printf '%s' "$R" | py 'import json,sys; print(json.load(sys.stdin).get("message",""))')
[ -n "$INT" ] || { echo "The integration was refused: $(printf '%s' "$R" | head -c 300)"; exit 1; }
echo "Integration valmora-lab: $INT"
ids=()
for f in ../detections/wazuh/*.json; do
  R=$(py "import json,sys; print(json.dumps({'integration': '$INT', 'resource': json.load(sys.stdin)}))" < "$f" | api POST /_plugins/_content_manager/rules)
  id=$(printf '%s' "$R" | py 'import json,sys; print(json.load(sys.stdin).get("message",""))' 2>/dev/null || true)
  if [ -n "$id" ]; then ids+=("$id"); echo "  rule $(basename "$f"): $id"; else echo "  rule $(basename "$f") refused: $(printf '%s' "$R" | head -c 300)"; fi
done
changes=$(printf '%s\n' "${ids[@]}" | py "import json,sys; r=[{'id':i.strip(),'operation':'add'} for i in sys.stdin if i.strip()]; print(json.dumps({'integrations':[{'id':'$INT','operation':'add'}],'rules':r}))")
for space in draft test; do
  printf '{"space": "%s", "changes": %s}' "$space" "$changes" | api POST /_plugins/_content_manager/promote >/dev/null \
    && echo "Promoted from $space." || echo "Promotion from $space failed: promote it in Ruleset management."
done
echo "Rules are live in the Custom space (detectors run on a schedule: allow a few minutes)."
