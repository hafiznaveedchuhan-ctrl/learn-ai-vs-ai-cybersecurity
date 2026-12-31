// Fills the templates in network/templates/ from the NetBox model: each router's nftables.nft (its stateful access
// lists, PAT and QoS marking) and hq-rtr's dnsmasq.conf (DHCP scopes). The rules themselves are written in the
// templates; what depends on the sites (which branches exist, their subnets, tunnels and ports) comes from NetBox.
import { readFileSync } from "node:fs";
import type { Model, Router } from "./netbox-model.js";
import { zoneOf } from "./render.js";

const tpl = (name: string) => readFileSync(new URL(`../templates/${name}`, import.meta.url), "utf8").replace(/^# TEMPLATE.*\n/, "");
const fill = (t: string, vars: Record<string, string>) => t.replace(/\{\{(\w+)\}\}/g, (_, k: string) => {
  if (!(k in vars)) throw new Error(`template needs {{${k}}}`); return vars[k]!;
});
const set = (xs: string[]) => `{ ${xs.join(", ")} }`;
const toInt = (ip: string) => ip.split(/[./]/).slice(0, 4).reduce((a, o) => a * 256 + Number(o), 0);
const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
const ip = (cidr: string) => cidr.split("/")[0]!;
const plus = (prefix: string, n: number) => { const p = ip(prefix).split(".").map(Number); p[3]! += n; return p.join("."); };

const branches = (m: Model) => m.routers.filter((r) => (r.siteNumber ?? 0) > 0).sort((a, b) => a.siteNumber! - b.siteNumber!);
const staff = (m: Model) => [m.zones.get("hq/staff")!, ...branches(m).map((b) => m.zones.get(`${b.site}/staff`)!)];
const staffAddress = (m: Model, r: Router) => r.interfaces.find((i) => i.address && zoneOf(m, r, i) === "staff")?.address;

function devices(m: Model): string[] {
  const out: string[] = [];
  for (const mem of m.policy.groups.DEVICES!.members) {
    if (mem === "routers:staff-address") for (const r of m.routers) { const a = staffAddress(m, r); if (a) out.push(ip(a)); }
    else out.push(mem.replace(/^(host|net):/, ""));
  }
  return out.sort((a, b) => toInt(a) - toInt(b));
}

export function renderNft(m: Model, r: Router): string | undefined {
  if (r.name === "hq-rtr") {
    const tun = r.interfaces.filter((i) => i.tunnel).sort((a, b) => natural(a.name, b.name));
    const nums = tun.map((i) => Number(i.name.replace("wg", "")));
    return fill(tpl("hq-rtr.nftables.nft"), {
      TUNNEL_RANGE: `wg${Math.min(...nums)}-${Math.max(...nums)}`,
      STAFF: set(staff(m)), DEVICES: set(devices(m)),
      WG_PORTS: `${51820 + Math.min(...nums)}-${51820 + Math.max(...nums)}`,
      WAN_IFS: set(tun.map((i) => i.tunnel!.source).sort(natural)),
      TUNNELS: tun.map((i) => i.name).join(", "),
    });
  }
  if ((r.siteNumber ?? 0) > 0) {
    const ospf = r.interfaces.filter((i) => i.ospf?.active).map((i) => i.name).sort((a, b) => (a.startsWith("wg") ? -1 : b.startsWith("wg") ? 1 : natural(a, b)));
    return fill(tpl("branch.nftables.nft"), {
      NAME: r.name, BR_STAFF: m.zones.get(`${r.site}/staff`)!,
      BRANCHES: set(branches(m).map((b) => `${ip(m.zones.get(`${b.site}/staff`)!).replace(/\.\d+$/, ".0")}/24`)), STAFF: set(staff(m)), OSPF_IFS: set(ospf),
    });
  }
  return undefined;   // hq-rtr2 and the edge have no access lists of their own
}

export function renderDnsmasq(m: Model): string {
  const b = branches(m);
  return fill(tpl("hq-rtr.dnsmasq.conf"), {
    BRANCH_RANGES: b.map((r) => { const p = m.zones.get(`${r.site}/staff`)!; return `dhcp-range=set:${r.site}-staff,${plus(p, 10)},${plus(p, 30)},255.255.255.224,8h`; }).join("\n"),
    BRANCH_GATEWAYS: b.map((r) => `dhcp-option=tag:${r.site}-staff,option:router,${ip(staffAddress(m, r)!)}`).join("\n"),
    BRANCH_HOSTS: b.map((r) => `dhcp-host=${r.site}-staff1,${plus(m.zones.get(`${r.site}/staff`)!, 10)}`).join("\n"),
  });
}
