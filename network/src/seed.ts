// One-time brownfield import: records today's hand-written routers (lab/configs/<router>/frr.conf) in NetBox as
// devices, interfaces, addresses, VRRP groups, WireGuard tunnels and OSPF settings, and stores the zone policy as
// the config context "valmora-zone-policy". After this, NetBox is the source of truth and lab/configs is generated.
// Safe to run again: it only creates what is missing, so it never overwrites a change made in NetBox since.
// Usage: npm run seed [-- <router> ...]   (policy changes go through "npm run policy", not here)
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { api, all, ensure } from "./netbox.js";
import { parseFrr, type FrrConfig } from "./frr-parse.js";
import { valmoraPolicy, Policy } from "./policy.js";

const LAB = new URL("../../lab/configs/", import.meta.url);
// Every router with a saved FRRouting config in lab/configs/ (or only those named).
const ROUTERS = process.argv.slice(2).length ? process.argv.slice(2)
  : readdirSync(LAB).filter((d) => existsSync(new URL(`${d}/frr.conf`, LAB))).sort();
const siteOf = (r: string) => (r.startsWith("hq-") ? "hq" : r === "edge" ? "lab-internet" : r.split("-")[0]!);

// ---- the kinds of objects every router needs
const mfr = await ensure("dcim/manufacturers", { slug: "frrouting" }, { name: "FRRouting", slug: "frrouting" });
const dtype = await ensure("dcim/device-types", { slug: "frr-router" }, { manufacturer: mfr.id, model: "FRRouting router (lab)", slug: "frr-router" });
const role = await ensure("dcim/device-roles", { slug: "router" }, { name: "router", slug: "router", color: "2196f3" });
const platform = await ensure("dcim/platforms", { slug: "frr" }, { name: "FRRouting", slug: "frr" });
await ensure("dcim/sites", { slug: "lab-internet" }, { name: "Lab internet (edge)", slug: "lab-internet", status: "active", description: "the lab's simulated internet, 203.0.113.0/24" });
for (const [slug, name] of [["tunnel", "tunnel"], ["internet", "internet"]] as const) await ensure("ipam/roles", { slug }, { name, slug });

// Custom fields: NetBox has no OSPF model, so OSPF settings are fields on the interface and the device.
const cf = async (name: string, type: string, objects: string[], label: string) =>
  ensure("extras/custom-fields", { name }, { name, label, type, object_types: objects, required: false });
await cf("ospf_area", "text", ["dcim.interface"], "OSPF area");
await cf("ospf_network", "text", ["dcim.interface"], "OSPF network type");
await cf("ospf_cost", "integer", ["dcim.interface"], "OSPF cost");
await cf("ospf_hello", "integer", ["dcim.interface"], "OSPF hello (s)");
await cf("ospf_dead", "integer", ["dcim.interface"], "OSPF dead (s)");
await cf("ospf_active", "boolean", ["dcim.interface"], "OSPF not passive");
await cf("config_notes", "longtext", ["dcim.interface"], "Notes written above the settings");
await cf("ospf_router_id", "text", ["dcim.device"], "OSPF router ID");
await cf("ospf_redistribute_static", "boolean", ["dcim.device"], "OSPF redistributes static routes");
await cf("ospf_default_originate", "boolean", ["dcim.device"], "OSPF originates the default route");
await cf("vrrp_advert_cs", "integer", ["ipam.fhrpgroup"], "VRRP advertisement interval (centiseconds)");

// The zone policy, validated, for every router (generate.ts reads it from each device's config context).
const policy = Policy.parse(valmoraPolicy);
await ensure("extras/config-contexts", { name: "valmora-zone-policy" }, { name: "valmora-zone-policy", weight: 1000, roles: [role.id], data: { policy },
  description: "Valmora's zone rules (step 6), turned into each router's access lists by network/src/generate.ts" });

const siteId = async (slug: string) => (await api<{ results: { id: number }[] }>("GET", `dcim/sites/?slug=${slug}`)).results[0]!.id;
const vlanId = async (site: number, vid: number) => (await api<{ results: { id: number }[] }>("GET", `ipam/vlans/?site_id=${site}&vid=${vid}`)).results[0]?.id;

const configs = new Map<string, FrrConfig>();
for (const r of ROUTERS) {
  const f = new URL(`${r}/frr.conf`, LAB);
  if (!existsSync(f)) throw new Error(`no ${r}/frr.conf in lab/configs`);
  configs.set(r, parseFrr(readFileSync(f, "utf8")));
}

const ifIds = new Map<string, number>();   // "router:interface" -> NetBox id
const ipIds = new Map<string, number>();   // "router:interface" -> its address's NetBox id
for (const [r, cfg] of configs) {
  const site = await siteId(siteOf(r));
  const dev = await ensure("dcim/devices", { name: r }, {
    name: r, device_type: dtype.id, role: role.id, platform: platform.id, site, status: "active",
    custom_fields: { ospf_router_id: cfg.ospf?.routerId ?? null, ospf_redistribute_static: cfg.ospf?.redistributeStatic ?? false,
      ospf_default_originate: cfg.ospf?.defaultOriginate ?? false },
    comments: cfg.header.join("\n"),
    local_context_data: { static_routes: cfg.statics.map((s) => ({ prefix: s.prefix, next_hop: s.nextHop, distance: s.distance ?? null, notes: s.notes })) },
  });
  for (const i of cfg.interfaces) {
    let parent: number | undefined;
    let vlan: number | undefined;
    const sub = i.name.match(/^(eth\d+)\.(\d+)$/);
    if (sub) {
      parent = (await ensure("dcim/interfaces", { device_id: dev.id, name: sub[1]! }, { device: dev.id, name: sub[1], type: "1000base-t", description: "trunk to the HQ switch (every zone, tagged)" })).id;
      vlan = await vlanId(site, Number(sub[2]));
    }
    const o = i.ospf;
    const iface = await ensure("dcim/interfaces", { device_id: dev.id, name: i.name }, {
      device: dev.id, name: i.name, type: i.name.startsWith("wg") || sub ? "virtual" : "1000base-t", parent: parent ?? null,
      mode: vlan ? "access" : null, untagged_vlan: vlan ?? null, description: i.description ?? "",
      custom_fields: { ospf_area: o?.area ?? null, ospf_network: o?.network ?? null, ospf_cost: o?.cost ?? null, ospf_hello: o?.hello ?? null,
        ospf_dead: o?.dead ?? null, ospf_active: o?.active ?? false, config_notes: i.notes.join("\n") || null },
    });
    ifIds.set(`${r}:${i.name}`, iface.id);
    if (i.address) {
      const ip = await ensure("ipam/ip-addresses", { address: i.address, interface_id: iface.id },
        { address: i.address, status: "active", assigned_object_type: "dcim.interface", assigned_object_id: iface.id });
      ipIds.set(`${r}:${i.name}`, ip.id);
    }
    if (i.vrrp) {
      const g = await ensure("ipam/fhrp-groups", { protocol: `vrrp${i.vrrp.version}`, group_id: i.vrrp.group },
        { protocol: `vrrp${i.vrrp.version}`, group_id: i.vrrp.group, name: `VRRP ${i.vrrp.group} (HQ staff)`, custom_fields: { vrrp_advert_cs: i.vrrp.advert } });
      await ensure("ipam/ip-addresses", { address: `${i.vrrp.vip}/${i.address!.split("/")[1]}`, fhrpgroup_id: g.id },
        { address: `${i.vrrp.vip}/${i.address!.split("/")[1]}`, status: "active", role: "vrrp", assigned_object_type: "ipam.fhrpgroup", assigned_object_id: g.id });
      await ensure("ipam/fhrp-group-assignments", { group_id: g.id, interface_id: iface.id },
        { group: g.id, interface_type: "dcim.interface", interface_id: iface.id, priority: i.vrrp.priority });
    }
  }
}

// WireGuard tunnels: each tunnel /30 joins two routers; its outside addresses are the WAN link between them.
const net30 = (a: string) => { const [ip] = a.split("/"); const n = ip!.split(".").map(Number); return `${n[0]}.${n[1]}.${n[2]}.${n[3]! & 252}/30`; };
const wanOf = (r: string) => configs.get(r)!.interfaces.filter((i) => !i.name.startsWith("wg") && i.address);
for (const [r, cfg] of configs) for (const t of cfg.interfaces.filter((i) => i.name.startsWith("wg") && i.address)) {
  const peer = [...configs].find(([pr, pc]) => pr !== r && pc.interfaces.some((i) => i.name.startsWith("wg") && i.address && net30(i.address) === net30(t.address!)));
  if (!peer || !r.startsWith("hq")) continue;   // each tunnel once, from the HQ end
  const [pr, pc] = peer;
  const pt = pc.interfaces.find((i) => i.name.startsWith("wg") && net30(i.address!) === net30(t.address!))!;
  const link = wanOf(r).find((w) => wanOf(pr).some((x) => net30(x.address!) === net30(w.address!)))!;
  const plink = wanOf(pr).find((x) => net30(x.address!) === net30(link.address!))!;
  const tun = await ensure("vpn/tunnels", { name: `hq-${pr.split("-")[0]}` }, { name: `hq-${pr.split("-")[0]}`, status: "active", encapsulation: "wireguard",
    description: `WireGuard tunnel ${t.address} between ${r} and ${pr}; keys in lab/secrets/` });
  await ensure("vpn/tunnel-terminations", { tunnel_id: tun.id, termination_id: ifIds.get(`${r}:${t.name}`)! },
    { tunnel: tun.id, role: "hub", termination_type: "dcim.interface", termination_id: ifIds.get(`${r}:${t.name}`), outside_ip: ipIds.get(`${r}:${link.name}`) });
  await ensure("vpn/tunnel-terminations", { tunnel_id: tun.id, termination_id: ifIds.get(`${pr}:${pt.name}`)! },
    { tunnel: tun.id, role: "spoke", termination_type: "dcim.interface", termination_id: ifIds.get(`${pr}:${pt.name}`), outside_ip: ipIds.get(`${pr}:${plink.name}`) });
}

// Links the plan doesn't list: tunnels, backup links and the internet edge, as prefixes with their roles.
const roles = new Map((await all<{ id: number; slug: string }>("ipam/roles/")).map((x) => [x.slug, x.id]));
for (const cfg of configs.values()) for (const i of cfg.interfaces) {
  if (!i.address || !/^(10\.66\.25[01]\.|203\.0\.113\.)/.test(i.address)) continue;
  const [ip, len] = i.address.split("/");
  const n = ip!.split(".").map(Number); const size = 2 ** (32 - Number(len));
  const prefix = `${n[0]}.${n[1]}.${n[2]}.${n[3]! - (n[3]! % size)}/${len}`;
  const r = i.address.startsWith("10.66.251.") ? "tunnel" : i.address.startsWith("203.") ? "internet" : "wan";
  await ensure("ipam/prefixes", { prefix }, { prefix, status: "active", role: roles.get(r), description: `${r} link (${i.description ?? i.name})`.slice(0, 200) });
}
console.log(`NetBox now holds ${configs.size} routers (${[...configs.keys()].join(", ")}), their interfaces, addresses, VRRP group, tunnels and the zone policy.`);
