# NetBox's MCP server, read-only (instruction 5)

**Settings:** `.mcp.json` at the fork's root (Claude Code) runs `network/mcp/netbox-mcp.sh`, which reads a
**read-only** NetBox token from `lab/secrets/netbox-mcp.env` (git-ignored, made once by `npm run mcp-token` in
`network/`) and starts `netbox-mcp-server` 1.6.0 with its write tools off (`ENABLE_WRITE_TOOLS=false`). No token is in
`.mcp.json` or in any committed file. Restart Claude Code after the first `npm run mcp-token`, then check `/mcp`.

**The token really is read-only:** with it, `GET /api/dcim/sites/` answered 200 and `POST /api/dcim/sites/` 403.

**Answered with the MCP tools only** (an MCP client on the server's stdio, 2026-12-31, on the cloud copy of the lab;
NetBox there listens on 8080, so `NETBOX_URL=http://127.0.0.1:8080/` was set for the test):

The server offers: `netbox_get_objects`, `netbox_get_object_by_id`, `netbox_get_changelogs`, `netbox_search_objects`,
`netbox_get_available_prefixes` (no write tool).

1. **Which prefixes does branch 2 have?** Tool `netbox_get_objects`, `object_type: ipam.prefix`,
   `filters: {site: br2, family: 4}`. 9 prefixes: the summary 10.66.2.0/24 (container) and its eight /27 zones:
   staff 10.66.2.0/27 (VLAN 10), servers .32/27 (20), ATM .64/27 (30), guest .96/27 (40), voice .128/27 (50),
   management .160/27 (60), and two reserved spares .192/27 (70) and .224/27 (80). (Each also has an IPv6 /64.)
2. **Which VLAN is the ATM zone at HQ?** Tool `netbox_get_objects`, `object_type: ipam.vlan`,
   `filters: {site: hq, role: atm}`. VLAN 30, named hq-atm (prefix 10.66.0.64/27).

Raw answers of both calls (fields trimmed by the call itself):
    CALL netbox_get_objects {"object_type": "ipam.prefix", "filters": {"site": "br2", "family": 4}, "fields": ["prefix", "role", "vlan", "status"], "limit": 20}
      count 9
       10.66.2.0/24 site VLAN None container
       10.66.2.0/27 staff VLAN 10 active
       10.66.2.32/27 servers VLAN 20 active
       10.66.2.64/27 atm VLAN 30 active
       10.66.2.96/27 guest VLAN 40 active
       10.66.2.128/27 voice VLAN 50 active
       10.66.2.160/27 mgmt VLAN 60 active
       10.66.2.192/27 spare-1 VLAN 70 reserved
       10.66.2.224/27 spare-2 VLAN 80 reserved
    CALL netbox_get_objects {"object_type": "ipam.vlan", "filters": {"site": "hq", "role": "atm"}, "fields": ["vid", "name", "role", "site"]}
      count 1
       VLAN 30 hq-atm atm hq
