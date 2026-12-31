// Turns the NetBox model into each router's configuration: FRRouting (what the lab runs) and Cisco IOS (what
// Batfish checks, and the form CCNA expects). Pure functions: no NetBox calls here, so tests can feed a model in.
import type { Model, Router, Iface } from "./netbox-model.js";
import type { Rule } from "./policy.js";

const HEADER = (r: string, form: string) => [
  `! ${r}: ${form}, generated from NetBox by network/src/generate.ts. Don't edit it by hand:`,
  `! change NetBox, run "npm run generate" in network/, check it ("npm run check"), then apply it ("npm run apply").`,
];

// ---------------------------------------------------------------- FRRouting
export function renderFrr(r: Router): string {
  const out: string[] = [...HEADER(r.name, "FRRouting configuration"), ...r.notes.map((n) => `! ${n}`), "frr defaults traditional", `hostname ${r.name}`,
    "log syslog informational", "service integrated-vtysh-config", "!"];
  for (const i of r.interfaces.filter((x) => x.address)) {
    out.push(`interface ${i.name}`);
    if (i.description) out.push(` description ${i.description}`);
    for (const n of i.notes) out.push(` ! ${n}`);
    out.push(` ip address ${i.address}`);
    if (i.ospf) {
      out.push(` ip ospf area ${i.ospf.area}`);
      if (i.ospf.network) out.push(` ip ospf network ${i.ospf.network}`);
      if (i.ospf.cost !== undefined) out.push(` ip ospf cost ${i.ospf.cost}`);
      if (i.ospf.hello !== undefined) out.push(` ip ospf hello-interval ${i.ospf.hello}`);
      if (i.ospf.dead !== undefined) out.push(` ip ospf dead-interval ${i.ospf.dead}`);
      if (i.ospf.active) out.push(" no ip ospf passive");
    }
    if (i.vrrp) {
      const v = i.vrrp;
      out.push(` vrrp ${v.group} version ${v.version}`, ` vrrp ${v.group} priority ${v.priority}`,
        ` vrrp ${v.group} advertisement-interval ${v.advert}`, ` vrrp ${v.group} ip ${v.vip}`);
    }
    out.push("!");
  }
  if (r.ospf) {
    out.push("router ospf", ` ospf router-id ${r.ospf.routerId}`, " passive-interface default");
    if (r.ospf.redistributeStatic) out.push(" redistribute static metric 1 metric-type 1");
    if (r.ospf.defaultOriginate) out.push(" default-information originate metric 20 metric-type 2");
    out.push("!");
  }
  for (const s of r.statics) {
    for (const n of s.notes) out.push(`! ${n}`);
    out.push(`ip route ${s.prefix} ${s.next_hop}${s.distance ? ` ${s.distance}` : ""}`, "!");
  }
  out.push("line vty", " exec-timeout 10 0", "!", "end");
  return out.join("\n") + "\n";
}

// ---------------------------------------------------------------- Cisco IOS
export const iosName = (n: string) => n.replace(/^eth(\d+)/, "GigabitEthernet0/$1").replace(/^wg(\d+)$/, "Tunnel$1");
const mask = (len: number) => [0, 1, 2, 3].map((o) => (len >= 8 * (o + 1) ? 255 : len <= 8 * o ? 0 : 256 - 2 ** (8 - (len - 8 * o)))).join(".");
const wild = (len: number) => mask(len).split(".").map((x) => 255 - Number(x)).join(".");
const ipOf = (cidr: string) => cidr.split("/")[0]!;
const lenOf = (cidr: string) => Number(cidr.split("/")[1]);
const toInt = (ip: string) => ip.split(".").reduce((a, o) => a * 256 + Number(o), 0);
export const inPrefix = (ip: string, prefix: string) => {
  const size = 2 ** (32 - lenOf(prefix));
  return Math.floor(toInt(ip) / size) === Math.floor(toInt(ipOf(prefix)) / size);
};
const netAddr = (prefix: string) => `${ipOf(prefix)} ${wild(lenOf(prefix))}`;

/** The zone of an interface: the site zone whose prefix holds its address, or "tunnel" for a WireGuard tunnel. */
export function zoneOf(m: Model, r: Router, i: Iface): string | undefined {
  if (i.name.startsWith("wg")) return "tunnel";
  if (!i.address) return undefined;
  for (const [k, p] of m.zones) if (k.startsWith(`${r.site}/`) && inPrefix(ipOf(i.address), p)) return k.split("/")[1];
  return undefined;
}

/** Sites that have a router, with their numbers: only these take part in the policy (STAFF, the other branches). */
const liveSites = (m: Model) => [...new Set(m.routers.filter((r) => r.siteNumber !== null).map((r) => r.site))];

function groupMembers(m: Model, name: string): string[] {
  const g = m.policy.groups[name];
  if (!g) throw new Error(`policy uses group ${name}, which isn't defined`);
  const out: string[] = [];
  for (const mem of g.members) {
    if (mem === "zone:*/staff") for (const s of liveSites(m)) { const p = m.zones.get(`${s}/staff`); if (p) out.push(`${ipOf(p)} ${mask(lenOf(p))}`); }
    else if (mem === "routers:staff-address") {
      for (const r of m.routers) for (const i of r.interfaces) if (i.address && zoneOf(m, r, i) === "staff") out.push(`host ${ipOf(i.address)}`);
    } else if (mem.startsWith("host:")) out.push(`host ${mem.slice(5)}`);
    else if (mem.startsWith("net:")) out.push(`${ipOf(mem.slice(4))} ${mask(lenOf(mem.slice(4)))}`);
    else throw new Error(`group ${name}: unknown member ${mem}`);
  }
  return out;
}

/** An address token in IOS words; a token that stands for several networks gives several. */
function addr(m: Model, r: Router, a: string): string[] {
  if (a === "any") return ["any"];
  if (a.startsWith("host:")) return [`host ${a.slice(5)}`];
  if (a.startsWith("net:")) return [netAddr(a.slice(4))];
  if (a.startsWith("group:")) return [`object-group ${a.slice(6)}`];
  if (a.startsWith("zone:")) { const p = m.zones.get(a.slice(5)); if (!p) throw new Error(`no prefix in NetBox for ${a}`); return [netAddr(p)]; }
  if (a === "branch:gateway") {
    const i = r.interfaces.find((x) => x.address && zoneOf(m, r, x) === "staff");
    if (!i) throw new Error(`${r.name} has no staff interface for branch:gateway`);
    return [`host ${ipOf(i.address!)}`];
  }
  if (a === "branch:staff") { const p = m.zones.get(`${r.site}/staff`)!; return [netAddr(p)]; }
  if (a === "branch:others") return liveSites(m).filter((s) => s !== r.site && s !== "hq").sort().map((s) => `${ipOf(m.zones.get(`${s}/staff`)!).replace(/\.\d+$/, ".0")} 0.0.0.255`);
  throw new Error(`unknown address ${a}`);
}

function aclLines(m: Model, r: Router, rules: Rule[]): string[] {
  const out: string[] = [];
  for (const x of rules) {
    if (x.remark) out.push(` remark ${x.remark}`);
    for (const s of addr(m, r, x.src)) for (const d of addr(m, r, x.dst)) {
      const parts = [` ${x.action.padEnd(6)}`, x.proto, s];
      if (x.srcPort) parts.push(`eq ${x.srcPort}`);
      parts.push(d);
      if (x.dstPort) parts.push(`eq ${x.dstPort}`);
      if (x.icmp) parts.push(x.icmp);
      if (x.established) parts.push("established");
      if (x.log) parts.push("log");
      out.push(parts.join(" "));
    }
  }
  return out;
}

export function renderIos(m: Model, r: Router): string {
  const out: string[] = [...HEADER(r.name, "Cisco IOS form (what Batfish checks)"),
    "! The WireGuard tunnels are shown as plain tunnel interfaces; their encrypted IOS form is in ios/vpn.txt.", `hostname ${r.name}`, "!"];
  const binds = r.name === "hq-rtr" ? m.policy.bindings.hq : r.siteNumber && r.siteNumber > 0 ? m.policy.bindings.branch : {};
  const accName = (n: string) => n.replace("{n}", String(r.siteNumber));
  const used = new Set<string>();
  for (const i of r.interfaces) {
    out.push(`interface ${iosName(i.name)}`);
    if (i.description) out.push(` description ${i.description}`);
    if (i.vlan && i.parent) out.push(` encapsulation dot1Q ${i.vlan}`);
    out.push(i.address ? ` ip address ${ipOf(i.address)} ${mask(lenOf(i.address))}` : " no ip address");
    if (i.tunnel) out.push(` tunnel source ${iosName(i.tunnel.source)}`, ` tunnel destination ${i.tunnel.destination}`);
    if (i.ospf) {
      out.push(` ip ospf 1 area ${i.ospf.area}`);
      if (i.ospf.network) out.push(` ip ospf network ${i.ospf.network}`);
      if (i.ospf.cost !== undefined) out.push(` ip ospf cost ${i.ospf.cost}`);
      if (i.ospf.hello !== undefined) out.push(` ip ospf hello-interval ${i.ospf.hello}`);
      if (i.ospf.dead !== undefined) out.push(` ip ospf dead-interval ${i.ospf.dead}`);
    }
    if (i.vrrp) {
      const v = i.vrrp;
      out.push(` vrrp ${v.group} ip ${v.vip}`, ` vrrp ${v.group} priority ${v.priority}`);
      // IOS advertises every second by default, which is FRR's 100 centiseconds; Batfish doesn't parse the timer line.
      if (v.advert !== 100) out.push(` vrrp ${v.group} timers advertise ${Math.max(1, Math.round(v.advert / 100))}`);
    }
    const z = zoneOf(m, r, i);
    const b = z ? binds[z] : undefined;
    if (b?.in) { out.push(` ip access-group ${accName(b.in)} in`); used.add(b.in); }
    if (b?.out) { out.push(` ip access-group ${accName(b.out)} out`); used.add(b.out); }
    out.push(" no shutdown", "!");
  }
  if (r.ospf) {
    out.push("router ospf 1", ` router-id ${r.ospf.routerId}`, " passive-interface default");
    for (const i of r.interfaces) if (i.ospf?.active) out.push(` no passive-interface ${iosName(i.name)}`);
    if (r.ospf.redistributeStatic) out.push(" redistribute static subnets metric 1 metric-type 1");
    if (r.ospf.defaultOriginate) out.push(" default-information originate metric 20 metric-type 2");
    out.push("!");
  }
  for (const s of r.statics) {
    const hop = s.next_hop === "blackhole" ? "Null0" : s.next_hop;
    out.push(`ip route ${ipOf(s.prefix)} ${mask(lenOf(s.prefix))} ${hop}${s.distance ? ` ${s.distance}` : ""}`);
  }
  if (r.statics.length) out.push("!");
  // Access lists, and the object groups they use, only on the routers that apply them.
  const groups = new Set<string>();
  for (const a of used) for (const x of m.policy.acls[a] ?? []) for (const t of [x.src, x.dst]) if (t.startsWith("group:")) groups.add(t.slice(6));
  for (const g of [...groups].sort()) out.push(`object-group network ${g}`, ` description ${m.policy.groups[g]!.description}`, ...groupMembers(m, g).map((x) => ` ${x}`), "!");
  for (const a of used) {
    const rules = m.policy.acls[a];
    if (!rules) throw new Error(`policy binds ${a}, which isn't defined`);
    out.push(`ip access-list extended ${accName(a)}`, ...aclLines(m, r, rules), "!");
  }
  if (r.siteNumber !== null) {
    out.push("ip access-list standard VTY-ADMIN", " remark SSH to the router from the admin desktop only", ` permit host ${m.policy.vtyAdmin}`, " deny   any log", "!",
      "line vty 0 4", " access-class VTY-ADMIN in", " transport input ssh", " exec-timeout 10 0", "!");
  }
  out.push("end");
  return out.join("\n") + "\n";
}
