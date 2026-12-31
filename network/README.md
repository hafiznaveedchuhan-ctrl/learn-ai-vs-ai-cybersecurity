# network/: Valmora's network as code (step 7)

NetBox is the source of truth. Every router's configuration is **generated** from it, **checked** by Batfish
before it is applied, **applied** one router at a time with a health check, and **rolled back** when the check
fails. A hand change to a router is a fault: change NetBox, then run the four commands.

```text
npm ci                      once
npm run generate            NetBox -> generated/frr (FRRouting), generated/ios (Cisco IOS, for Batfish),
                            generated/nft (nftables, from templates/), generated/dnsmasq (hq-rtr's DHCP scopes)
npm run compare             generated/ vs lab/configs/ (the configs the lab runs): every difference
npm run check               Batfish on generated/ios: 4 questions block a change, 4 warn (checks/run.ts)
npm run apply               the checked configs to the lab, router by router, with health check and rollback
```

Making a change:

| Change | How |
| --- | --- |
| a new branch | `npm run add-branch -- <N>` (the address plan's links, tunnel, LAN, backup link and router ID) |
| the zone policy (who may reach what) | edit `src/policy.ts`, `npm run policy` (shows the diff, writes NetBox's config context) |
| anything else | in NetBox (UI or API), then generate |
| try a change without NetBox | `npm run generate -- --policy-patch proposals/<x>/patch.json --out proposals/<x>`, then `npm run check -- --ios proposals/<x>/ios` |

`apply` refuses content Batfish hasn't passed (`checks/.last-pass.json` holds the fingerprint of the passed
`generated/`). `--drill` skips that gate, only to practise a rollback.

First time on a new NetBox (`lab/up.sh --with netbox`): `npm run load` in `tools/netbox-load` (the plan), then
`npm run seed` here (imports the routers from `lab/configs/`, once; it never overwrites NetBox), then
`npm run mcp-token` (the read-only token for NetBox's MCP server, `.mcp.json` at the fork's root). The NetBox
admin token is read from `lab/secrets/netbox.env` and never printed.

| Where | What |
| --- | --- |
| `src/netbox.ts`, `src/netbox-model.ts` | the REST client and the model of the network it reads |
| `src/render.ts`, `src/render-files.ts`, `templates/` | FRRouting and IOS, then nftables and dnsmasq |
| `src/policy.ts` | the zone rules as data (ids S1, G1, ... as in tests/zones.sh) |
| `checks/` | the Batfish questions (`run.ts`), how Batfish is asked (`batfish.ts`), the accepted paths (`baseline.json`) |
| `apply.ts` | apply, health check, rollback |
| `mcp/netbox-mcp.sh` | starts NetBox's MCP server read-only for your agent |
