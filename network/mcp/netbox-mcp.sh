#!/usr/bin/env bash
# Starts NetBox's MCP server (netboxlabs/netbox-mcp-server) for your agent, READ-ONLY, on the lab's NetBox.
# .mcp.json runs this file, so no token is ever written there: it is read here from lab/secrets/netbox-mcp.env,
# a read-only NetBox token (write_enabled false) that "npm run mcp-token" in network/ makes once. The server's
# write tools stay off (it is read-only unless told otherwise), and the token couldn't write anyway.
set -euo pipefail
cd "$(dirname "$0")/../.."
f=lab/secrets/netbox-mcp.env
[ -s "$f" ] || { echo "netbox-mcp.sh: no $f yet: start NetBox (lab/up.sh --with netbox), then run npm run mcp-token in network/" >&2; exit 1; }
NETBOX_TOKEN=$(sed -n 's/^NETBOX_MCP_TOKEN=//p' "$f")
export NETBOX_TOKEN
export NETBOX_URL="${NETBOX_URL:-http://127.0.0.1:8000/}"
export ENABLE_WRITE_TOOLS=false   # never on: the agent reads NetBox, changes go through network/ and a person
exec uvx netbox-mcp-server@1.6.0 "$@"
