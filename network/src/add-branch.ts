// Proposes a new branch in NetBox, following the address plan (step 2) and the step-5/6 design: a router brN-rtr
// with its WAN link to hq-rtr (the plan's 10.66.250.x/30), a WireGuard tunnel to HQ (10.66.251.(4N-4)/30, OSPF cost
// 10), its staff LAN (10.66.N.0/27, gateway .1), a backup link to the branch before it (cost 100), and its /24
// summary into OSPF. NetBox only: nothing touches the lab until the change is generated, checked and approved.
// Usage: npm run add-branch -- 4
import { readFileSync } from "node:fs";
import { api, ensure } from "./netbox.js";

const n = Number(process.argv[2]);
if (!Number.isInteger(n) || n < 2 || n > 40) throw new Error("usage: npm run add-branch -- <branch number 2-40>");
const plan = JSON.parse(readFileSync(new URL("../../step-02-address-plan-and-subnetting/plan.json", import.meta.url), "utf8"));
const site = `br${n}`, r = `br${n}-rtr`, prev = `br${n - 1}-rtr`;
const wan = plan.wan.find((w: any) => w.site === site)?.v4 as string;
if (!wan) throw new Error(`the plan has no WAN link for ${site}`);
const q = <T = any>(p: string) => api<{ results: T[] }>("GET", p).then((x) => x.results);
const one = async (p: string) => { const x = await q<any>(p); if (x.length !== 1) throw new Error(`${p}: expected one, found ${x.length}`); return x[0]; };
const oct = (cidr: string) => cidr.split("/")[0]!.split(".").map(Number);
const at = (cidr: string, k: number) => { const o = oct(cidr); return `${o[0]}.${o[1]}.${o[2]}.${o[3]! + k}`; };

const siteId = (await one(`dcim/sites/?slug=${site}`)).id;
const dtype = await one("dcim/device-types/?slug=frr-router"), role = await one("dcim/device-roles/?slug=router"), platform = await one("dcim/platforms/?slug=frr");
const hq = await one("dcim/devices/?name=hq-rtr"), before = await one(`dcim/devices/?name=${prev}`);
if ((await q(`dcim/devices/?name=${r}`)).length) { console.log(`${r} is already in NetBox: nothing to do.`); process.exit(0); }

// The next free interfaces: hq-rtr's next ethN and wgN, the previous branch's next ethN.
const ifsOf = async (d: number) => (await q<any>(`dcim/interfaces/?device_id=${d}&limit=0`)).map((i) => i.name as string);
const nextEth = (names: string[]) => `eth${Math.max(...names.filter((x) => /^eth\d+$/.test(x)).map((x) => Number(x.slice(3)))) + 1}`;
const hqEth = nextEth(await ifsOf(hq.id)), prevEth = nextEth(await ifsOf(before.id)), hqWg = `wg${n}`;
const tun = `10.66.251.${4 * (n - 1)}/30`;
// Backup links sit at the top of 10.66.250.0/24 (.236 hq-rtr2-br1, .240 br1-br2, .244 br2-br3): take the next /30.
const used = (await q<any>("ipam/prefixes/?q=10.66.250.&family=4&limit=0")).map((p) => oct(p.prefix)[3]!).filter((x) => x >= 200);
const backup = `10.66.250.${Math.max(...used) + 4}/30`;
if (Math.max(...used) + 4 > 252) throw new Error("no free backup /30 left at the top of 10.66.250.0/24");

const dev = await api<any>("POST", "dcim/devices/", { name: r, device_type: dtype.id, role: role.id, platform: platform.id, site: siteId, status: "planned",
  comments: "Login banner: banner.txt, SSH and the local user: mgmt.sh. IOS form: network/generated/ios/" + r + ".cfg\nStep 7: added as code (network/src/add-branch.ts), proposed on the branch network/branch-4.",
  custom_fields: { ospf_router_id: `10.66.255.${10 + n}`, ospf_redistribute_static: true, ospf_default_originate: false },
  local_context_data: { static_routes: [{ prefix: `10.66.${n}.0/24`, next_hop: "blackhole", distance: null, notes: ["This site's block, sent into OSPF as one summary route; the blackhole drops traffic for unused parts of it."] }] } });
const ospf = (cost: number) => ({ ospf_area: "0", ospf_network: "point-to-point", ospf_cost: cost, ospf_hello: 1, ospf_dead: 4, ospf_active: true });
const mk = async (device: number, name: string, type: string, description: string, address: string, cf: Record<string, unknown> = {}) => {
  const i = await api<any>("POST", "dcim/interfaces/", { device, name, type, description, custom_fields: cf });
  const ip = await api<any>("POST", "ipam/ip-addresses/", { address, status: "active", assigned_object_type: "dcim.interface", assigned_object_id: i.id });
  return { i, ip };
};
const hqWan = await mk(hq.id, hqEth, "1000base-t", `WAN to ${r}: carries only the encrypted WireGuard tunnel ${hqWg} (step 6)`, `${at(wan, 1)}/30`);
const brWan = await mk(dev.id, "eth1", "1000base-t", "WAN to hq-rtr: carries only the encrypted WireGuard tunnel wg0 (step 6)", `${at(wan, 2)}/30`);
const hqTun = await mk(hq.id, hqWg, "virtual", `WireGuard tunnel to ${r} (main path; made by wg.sh, keys in lab/secrets/)`, `${at(tun, 1)}/30`, ospf(10));
const brTun = await mk(dev.id, "wg0", "virtual", "WireGuard tunnel to hq-rtr (main path; made by wg.sh, keys in lab/secrets/)", `${at(tun, 2)}/30`, ospf(10));
await mk(dev.id, "eth2", "1000base-t", `branch ${n} staff LAN (VLAN 10 zone); sent to HQ inside the 10.66.${n}.0/24 summary`, `10.66.${n}.1/27`);
await mk(before.id, prevEth, "1000base-t", `backup link to ${r}`, `${at(backup, 1)}/30`, ospf(100));
await mk(dev.id, "eth3", "1000base-t", `backup link to ${prev}`, `${at(backup, 2)}/30`, ospf(100));
const t = await api<any>("POST", "vpn/tunnels/", { name: `hq-${site}`, status: "planned", encapsulation: "wireguard", description: `WireGuard tunnel ${tun} between hq-rtr and ${r}; keys in lab/secrets/` });
await api("POST", "vpn/tunnel-terminations/", { tunnel: t.id, role: "hub", termination_type: "dcim.interface", termination_id: hqTun.i.id, outside_ip: hqWan.ip.id });
await api("POST", "vpn/tunnel-terminations/", { tunnel: t.id, role: "spoke", termination_type: "dcim.interface", termination_id: brTun.i.id, outside_ip: brWan.ip.id });
const roles = new Map((await q<any>("ipam/roles/?limit=0")).map((x) => [x.slug, x.id]));
await ensure("ipam/prefixes", { prefix: tun }, { prefix: tun, status: "active", role: roles.get("tunnel"), description: `tunnel link (hq-rtr ${hqWg} - ${r} wg0)` });
await ensure("ipam/prefixes", { prefix: backup }, { prefix: backup, status: "active", role: roles.get("wan"), description: `wan link (backup ${prev} ${prevEth} - ${r} eth3)` });
console.log(`Proposed ${r} in NetBox (status planned): WAN ${wan} on hq-rtr ${hqEth}, tunnel ${tun} (hq-rtr ${hqWg}, port ${51820 + n}), staff 10.66.${n}.0/27, backup ${backup} to ${prev} ${prevEth}, router-id 10.66.255.${10 + n}.`);
