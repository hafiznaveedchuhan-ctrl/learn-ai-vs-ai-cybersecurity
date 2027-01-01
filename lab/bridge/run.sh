#!/usr/bin/env bash
# Build and start the lab bridge as the container valmora-bridge (lab/down.sh stops it).
# Usage: lab/bridge/run.sh https://sentinel-step-12.<your-subdomain>.workers.dev/ingest
#
# It needs Wazuh running (lab/up.sh --soc) and, in lab/secrets/ (git-ignored, never typed into a chat):
#   bridge-ingest.key   Valmora's ingest key. Make it in sentinel/ with scripts/new-ingest-key.ts (step 12) and save it there.
#   bridge-signing.key  made here on first run; give Sentinel the same value once, in your own terminal:
#                       cd sentinel && npx cf workers secrets update BRIDGE_SIGNING_KEY   (paste the file's one line when asked)
#   bridge-reader.pw    made here: the password of a read-only indexer user that can read findings and nothing else.
#
# The bridge publishes no port. It talks to the indexer on the SOC network and out to Sentinel, nothing else.
set -euo pipefail
cd "$(dirname "$0")/.."
URL="${1:?Sentinel ingest URL, https://.../ingest}"
case "$URL" in https://*/ingest) ;; *) echo "The URL must be https://.../ingest"; exit 1 ;; esac
docker ps --format '{{.Names}}' | grep -qx valmora-wazuh-indexer || { echo "Start Wazuh first: lab/up.sh --soc"; exit 1; }
[ -s secrets/bridge-ingest.key ] || { echo "Put Valmora's ingest key in lab/secrets/bridge-ingest.key first."; exit 1; }
if [ ! -s secrets/bridge-signing.key ]; then
  (umask 077; openssl rand -base64 48 | tr -d '\n' > secrets/bridge-signing.key)
  echo "New bridge signing key in lab/secrets/bridge-signing.key. Give it to Sentinel once:"
  echo "  cd sentinel && npx cf workers secrets update BRIDGE_SIGNING_KEY   (paste the file's one line when asked)"
fi
[ -s secrets/bridge-reader.pw ] || (umask 077; openssl rand -base64 30 | tr -d '\n/+=' > secrets/bridge-reader.pw)

# A read-only indexer role and user: read findings, nothing else (no write, no other index, no cluster admin).
P=$(grep '^WAZUH_INDEXER_ADMIN_PASSWORD=' secrets/wazuh/credentials/indexer.env | cut -d= -f2-)
IX() { docker exec -i -e P="$P" valmora-wazuh-indexer sh -c "curl -sk -u \"admin:\$P\" -H 'Content-Type: application/json' $1"; }
IX "-X PUT https://localhost:9200/_plugins/_security/api/roles/bridge_reader --data-binary @-" >/dev/null <<'JSON'
{"cluster_permissions": [], "index_permissions": [{"index_patterns": ["wazuh-findings-v5*"], "allowed_actions": ["read"]}]}
JSON
printf '{"password": "%s", "backend_roles": []}' "$(cat secrets/bridge-reader.pw)" \
  | IX "-X PUT https://localhost:9200/_plugins/_security/api/internalusers/bridge-reader --data-binary @-" >/dev/null
IX "-X PUT https://localhost:9200/_plugins/_security/api/rolesmapping/bridge_reader --data-binary @-" >/dev/null <<'JSON'
{"users": ["bridge-reader"]}
JSON

mkdir -p secrets/bridge-state && chmod 700 secrets/bridge-state
docker build -q -t valmora/bridge:2027.01 bridge >/dev/null
docker rm -f valmora-bridge >/dev/null 2>&1 || true
# Runs as your user so it can read the git-ignored key files (mode 600), never as root.
# On Docker's default network (the one way out, to Sentinel) and the SOC network (to the indexer). No -p: no port.
docker create --name valmora-bridge --label valmora=bridge --restart unless-stopped \
  --read-only --cap-drop ALL --security-opt no-new-privileges --user "$(id -u):$(id -g)" \
  -v "$PWD/secrets/bridge-ingest.key:/keys/ingest:ro" \
  -v "$PWD/secrets/bridge-signing.key:/keys/signing:ro" \
  -v "$PWD/secrets/bridge-reader.pw:/keys/indexer:ro" \
  -v "$PWD/secrets/wazuh/certs/root-ca.pem:/keys/lab-ca.pem:ro" \
  -v "$PWD/secrets/bridge-state:/state" \
  -e BRIDGE_SENTINEL_URL="$URL" -e BRIDGE_ORG=valmora \
  -e BRIDGE_INDEXER_URL=https://wazuh.indexer:9200 -e BRIDGE_INDEXER_CA=/keys/lab-ca.pem \
  -e BRIDGE_INDEXER_PASSWORD_FILE=/keys/indexer -e BRIDGE_STATE=/state/state.json \
  -e BRIDGE_INGEST_KEY_FILE=/keys/ingest -e BRIDGE_SIGNING_KEY_FILE=/keys/signing \
  valmora/bridge:2027.01 >/dev/null
docker network connect valmora-soc valmora-bridge
docker start valmora-bridge >/dev/null
echo "valmora-bridge is running. Its log: docker logs -f valmora-bridge"
