# Step 07 build notes: how the network became code, and what each test showed

Built and tested on a cloud copy of the lab (Linux namespaces, no Docker daemon; see "What the cloud couldn't
test"). NetBox 4.7.7 and Batfish (batfish/allinone) ran from their own images.

## 1. NetBox as the source of truth (instruction 3)
- `tools/netbox-load` loads the address plan (step 2). `network/src/seed.ts` then imports today's six routers from
  `lab/configs/*/frr.conf` **once** (a brownfield import): devices, interfaces, addresses, the VRRP group (an FHRP
  group), the three WireGuard tunnels (NetBox VPN tunnels, outside address = the WAN link), OSPF settings (custom
  fields, NetBox has no OSPF model), static routes (each router's config context) and the zone policy (config
  context `valmora-zone-policy`). It only creates what is missing, so it never overwrites NetBox later.
- `npm run generate` writes FRRouting, IOS, nftables (from `templates/`) and hq-rtr's DHCP scopes.
- `npm run compare`: **no difference** with the working configs (`generator-vs-lab.txt`). The first compare found a
  real generator bug (VRRP version read as NaN from NetBox's API), fixed before anything was applied.
- **Repeated from an empty NetBox** (database dropped and recreated): load, seed, generate, compare: no difference.

## 2. The check (instruction 4): my design call A, strict
Blocking: Q1 guests reach inside; Q2 anything but the admin zone reaches management; Q3 ATMs reach anything but the
ATM controller on 8443; Q4 a branch loses its path to HQ or a route leaks. Warnings: W1 ACL lines that never match,
W2 unused definitions, W3 lines Batfish can't read, W4 new zone-to-zone paths against `checks/baseline.json`.

Two things Batfish needed, both in `checks/batfish.ts`, both said in every report:
- Batfish models neither WireGuard nor an IOS IPsec VTI here (IPsec phase 2 never came up, with IKEv1 or IKEv2), so
  with tunnel interfaces OSPF learned **nothing** over the tunnels and every branch looped through its backup links.
  The check's view turns each tunnel into a point-to-point link with the same address: OSPF then matches the lab.
- IOS access lists are stateless. Batfish counts an answer packet (SYN-ACK) that an `established` line lets through
  as a way in. The zone questions use a view without the `established` and `echo-reply` lines, so every flow found
  could **start** a connection. (Proved on a one-router test: with the line, Batfish reported a SYN-ACK flow.)

**First run on today's network: BLOCKED, Q1 and Q2** (`check-first-run.md`). Why, before changing anything:
1. Q1 and Q2 (guest and voice DHCP): the IOS form allowed DHCP (UDP 67) to **any** address, so a guest could send to
   any inside host on port 67. The lab's nftables never allowed that (guests only reach eth5); my IOS translation
   was too wide. Fixed in the policy: DHCP to 255.255.255.255 and the zone's own gateway only. Same for voice and the
   branch relays.
2. Q2 (OSPF): **a real hole in the lab.** hq-rtr accepted OSPF and VRRP from any 10.66.0.0/16 address, so a desktop
   in any zone or branch could send OSPF packets to hq-rtr (no OSPF authentication). The branches the same.
   Fixed as change 1: OSPF and VRRP only from the routers' own addresses ($DEVICES at HQ; the tunnel and backup-link
   ranges at the branches, on their OSPF interfaces), and in the IOS form OSPF on the tunnels only from 10.66.251.0/24.

Change 1 went through the whole path: `npm run policy` (diff: `change-1-policy-diff.txt`), generate, check
(**PASS**, `check-today.md`), apply (`apply-change-1.txt`: six routers, every neighbour Full again, every OSPF link
answering). After it: `tests/zones.sh` 32/32, `tests/services.sh` 36/36 (`*-after-change-1.txt`), `tests/routing.sh`
parts 1 to 5 pass; part 6 (VRRP) needs real VLANs, so I failed hq-rtr's staff VLAN by hand instead: hq-rtr2 became
Master, HQ staff still reached branch 1 (3 of 3 pings), hq-rtr took it back when the VLAN came up.

## 3. NetBox's MCP server (instruction 5): `netbox-mcp.md`
`.mcp.json` runs `network/mcp/netbox-mcp.sh` with a separate **read-only** NetBox token (write_enabled false: a
write with it answered 403) and the server's write tools off. No token in any committed file.

## 4. A rollback (instruction 7): `rollback-drill.txt`
The broken change is one Batfish **can't** see: a typo in the branch nftables template (OSPF from 10.66.252.0/24
instead of .251). Batfish passed it (it reads the IOS form), apply put it on br2-rtr, OSPF to hq-rtr dropped, the
health check failed and br2-rtr got its old config back with all three neighbours Full again. The template was
then put back (compare: no difference). This is why the health check exists beside the pre-change check.

## 5. The bad change (instruction 8): `network/proposals/guest-print/`
"Let guests print": two lines letting guests reach the file server's printer (TCP 9100 and 631), generated without
touching NetBox (`--policy-patch`). The check: **BLOCKED, Q1**, a guest's SYN to 10.66.0.41:631 delivered, with the
line that let it through. Not applied. Batfish shows one example flow per question (here 631; 9100 is open too).

## What the cloud couldn't test (do these in your lab)
- Batfish and NetBox ran from their images without Docker: in your lab run `lab/up.sh --with netbox --with batfish`.
  NetBox is on 127.0.0.1:8000 there (8080 in the cloud), which every script uses by default.
- The NetBox MCP server was tested with an MCP client, not inside Claude Code: restart Claude Code, check `/mcp`.
- No real VLANs or kernel WireGuard (same as step 6).
