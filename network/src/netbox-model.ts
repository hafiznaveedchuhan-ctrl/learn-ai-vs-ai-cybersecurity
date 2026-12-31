// Reads everything the generator needs from NetBox's REST API into one plain model of the network.
import { all, api } from "./netbox.js";
import { Policy } from "./policy.js";

export interface Iface {
  name: string; description: string; notes: string[]; address?: string; vlan?: number; parent?: string; virtual: boolean;
  ospf?: { area: string; network?: string; cost?: number; hello?: number; dead?: number; active: boolean };
  vrrp?: { group: number; version: number; priority: number; advert: number; vip: string };
  tunnel?: { source: string; destination: string; peer: string };
}
export interface Router {
  name: string; site: string; siteNumber: number | null; notes: string[];
  ospf?: { routerId: string; redistributeStatic: boolean; defaultOriginate: boolean };
  interfaces: Iface[];
  statics: { prefix: string; next_hop: string; distance: number | null; notes: string[] }[];
}
export interface Model { routers: Router[]; policy: Policy; zones: Map<string, string> /* "site/zone" -> IPv4 prefix */ }

export async function loadModel(): Promise<Model> {
  const devices = await all<any>("dcim/devices/?role=router&ordering=name");
  const interfaces = await all<any>("dcim/interfaces/?role=router");
  const addresses = await all<any>("ipam/ip-addresses/?family=4");
  const fhrp = await all<any>("ipam/fhrp-group-assignments/");
  const groups = await all<any>("ipam/fhrp-groups/");
  const terms = await all<any>("vpn/tunnel-terminations/");
  const prefixes = await all<any>("ipam/prefixes/?family=4&status=active");

  const zones = new Map<string, string>();
  const siteSlugs = new Map<number, string>((await all<any>("dcim/sites/")).map((s) => [s.id, s.slug]));
  for (const p of prefixes) if (p.role && p.scope_type === "dcim.site") zones.set(`${siteSlugs.get(p.scope_id)}/${p.role.slug}`, p.prefix);

  const ipByIf = new Map<number, string>();
  for (const a of addresses) if (a.assigned_object_type === "dcim.interface") ipByIf.set(a.assigned_object_id, a.address);
  const vipByGroup = new Map<number, string>();
  for (const a of addresses) if (a.assigned_object_type === "ipam.fhrpgroup") vipByGroup.set(a.assigned_object_id, a.address.split("/")[0]);
  const ifById = new Map<number, any>(interfaces.map((i) => [i.id, i]));

  let policy: Policy | undefined;
  const routers: Router[] = [];
  for (const d of devices) {
    const full = await api<any>("GET", `dcim/devices/${d.id}/`);   // the list view leaves out config_context
    const ctx = full.config_context ?? {};
    if (ctx.policy && !policy) policy = Policy.parse(ctx.policy);
    const cf = d.custom_fields ?? {};
    const site = d.site.slug as string;
    const r: Router = {
      name: d.name, notes: d.comments ? String(d.comments).split("\n") : [], site, siteNumber: site === "hq" ? 0 : /^br(\d+)$/.test(site) ? Number(site.slice(2)) : null,
      ospf: cf.ospf_router_id ? { routerId: cf.ospf_router_id, redistributeStatic: !!cf.ospf_redistribute_static, defaultOriginate: !!cf.ospf_default_originate } : undefined,
      interfaces: [], statics: ctx.static_routes ?? [],
    };
    for (const i of interfaces.filter((x) => x.device.id === d.id)) {
      const c = i.custom_fields ?? {};
      const iface: Iface = {
        name: i.name, description: i.description ?? "", notes: c.config_notes ? String(c.config_notes).split("\n") : [],
        address: ipByIf.get(i.id), vlan: i.untagged_vlan?.vid, parent: i.parent?.name, virtual: i.type?.value === "virtual",
        ospf: c.ospf_area ? { area: c.ospf_area, network: c.ospf_network ?? undefined, cost: c.ospf_cost ?? undefined, hello: c.ospf_hello ?? undefined,
          dead: c.ospf_dead ?? undefined, active: !!c.ospf_active } : undefined,
      };
      const a = fhrp.find((x) => x.interface_type === "dcim.interface" && x.interface_id === i.id);
      if (a) {
        const g = groups.find((x) => x.id === a.group.id);
        iface.vrrp = { group: g.group_id, version: Number(String(typeof g.protocol === "string" ? g.protocol : g.protocol.value).replace("vrrp", "")), priority: a.priority,
          advert: g.custom_fields?.vrrp_advert_cs ?? 100, vip: vipByGroup.get(g.id)! };
      }
      const t = terms.find((x) => x.termination_type === "dcim.interface" && x.termination_id === i.id);
      if (t) {
        const other = terms.find((x) => x.tunnel.id === t.tunnel.id && x.id !== t.id);
        const src = addresses.find((x) => x.id === t.outside_ip?.id);
        const dst = addresses.find((x) => x.id === other?.outside_ip?.id);
        if (src && dst && other) iface.tunnel = { source: ifById.get(src.assigned_object_id)?.name, destination: dst.address.split("/")[0],
          peer: ifById.get(other.termination_id)?.device?.name };
      }
      r.interfaces.push(iface);
    }
    routers.push(r);
  }
  if (!policy) throw new Error('NetBox has no config context "valmora-zone-policy": run npm run seed first');
  return { routers, policy, zones };
}
