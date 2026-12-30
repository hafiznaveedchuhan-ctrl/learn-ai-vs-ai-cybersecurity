// Builds Valmora's address plan from the step 02 design call and writes it out:
//   step-02-address-plan-and-subnetting/plan-ipv4.md, plan-ipv6.md and plan.json (read by tools/netbox-load).
// Design: a /24 per site, third octet = site number (HQ = 0, branches 1-40); each zone a /27 in a fixed place;
// WAN links are /30s in 10.66.250.0/24. IPv6: a /48 per site, fd66:<site>::/48, a /64 per zone with the VLAN ID as the subnet ID.
// Usage: npm run plan
import { writeFileSync, mkdirSync } from "node:fs";
import { BlockList } from "node:net";
import { subnetInfo, summarise, overlaps } from "./ipv4.js";

export const ZONES = [
  { name: "staff", vlan: 10, offset: 0 },
  { name: "servers", vlan: 20, offset: 32 },
  { name: "atm", vlan: 30, offset: 64 },
  { name: "guest", vlan: 40, offset: 96 },
  { name: "voice", vlan: 50, offset: 128 },
  { name: "mgmt", vlan: 60, offset: 160 },
  { name: "spare-1", vlan: 70, offset: 192 },
  { name: "spare-2", vlan: 80, offset: 224 },
] as const;

export const BRANCHES = 40;
export const WAN_BLOCK = "10.66.250.0/24";

export interface PlanPrefix { site: string; zone: string; vlan: number; v4: string; v6: string }
export interface Plan { sites: { name: string; number: number; v4: string; v6: string }[]; prefixes: PlanPrefix[]; wan: { site: string; v4: string }[] }

const siteName = (n: number) => (n === 0 ? "hq" : `br${n}`);
// fd66::/32 fixes the first two groups (fd66:0000), so the site is the third group and the zone the fourth.
// The site number is written in decimal digits inside the hex group, so fd66:0:17:: reads as branch 17 at a glance.
const v6Site = (n: number) => `fd66:0:${n}`;

export function buildPlan(): Plan {
  const sites: Plan["sites"] = [];
  const prefixes: PlanPrefix[] = [];
  const wan: Plan["wan"] = [];
  for (let n = 0; n <= BRANCHES; n++) {
    const name = siteName(n);
    sites.push({ name, number: n, v4: `10.66.${n}.0/24`, v6: `${v6Site(n)}::/48` });
    for (const z of ZONES) {
      prefixes.push({ site: name, zone: z.name, vlan: z.vlan, v4: `10.66.${n}.${z.offset}/27`, v6: `${v6Site(n)}:${z.vlan}::/64` });
    }
    if (n > 0) wan.push({ site: name, v4: `10.66.250.${(n - 1) * 4}/30` });
  }
  return { sites, prefixes, wan };
}

/** Every check the step's testing targets name: no overlaps, each site summarises to one route. */
export function checkPlan(p: Plan): string[] {
  const problems: string[] = [];
  const scope6 = new BlockList();
  scope6.addSubnet("fd66::", 32, "ipv6");
  for (const s of p.sites) if (!scope6.check(s.v6.split("/")[0]!, "ipv6")) problems.push(`${s.name}: ${s.v6} is outside fd66::/32`);
  const all = [...p.prefixes.map((x) => x.v4), ...p.wan.map((w) => w.v4)];
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++)
      if (overlaps(all[i]!, all[j]!)) problems.push(`overlap: ${all[i]} and ${all[j]}`);
  for (const s of p.sites) {
    const mine = p.prefixes.filter((x) => x.site === s.name).map((x) => x.v4);
    if (summarise(mine) !== s.v4) problems.push(`${s.name}: zones don't summarise to ${s.v4}`);
    const site6 = new BlockList();
    const [net6] = s.v6.split("/");
    site6.addSubnet(net6!, 48, "ipv6");
    for (const x of p.prefixes.filter((y) => y.site === s.name)) {
      if (!site6.check(x.v6.split("/")[0]!, "ipv6")) problems.push(`${s.name}: ${x.v6} lies outside ${s.v6}`);
    }
  }
  return problems;
}

function v4Markdown(p: Plan): string {
  const rows = p.prefixes.map((x) => {
    const i = subnetInfo(x.v4);
    return `| ${x.site} | ${x.zone} | ${x.vlan} | ${i.network}/${i.prefix} | ${i.mask} | ${i.firstHost} | ${i.lastHost} | ${i.broadcast} | ${i.usableHosts} |`;
  });
  const wanRows = p.wan.map((w) => {
    const i = subnetInfo(w.v4);
    return `| hq–${w.site} | ${i.network}/${i.prefix} | ${i.firstHost} (hq-rtr) | ${i.lastHost} (${w.site}-rtr) | ${i.broadcast} |`;
  });
  const sum = p.sites.map((s) => `| ${s.name} | ${s.v4} |`);
  return [
    "# Valmora IPv4 address plan",
    "",
    "Block: 10.66.0.0/16 (the lab's block in SCOPE.md). One /24 per site: the third octet is the site number (HQ = 0, branch N = N).",
    "Inside each site, every zone is a /27 in the same place, so the last octet tells you the zone:",
    "",
    "| Last octet | Zone | VLAN |",
    "| --- | --- | --- |",
    ...ZONES.map((z) => `| .${z.offset}–.${z.offset + 31} | ${z.name} | ${z.vlan} |`),
    "",
    "Gateway: the first host of each zone (.1, .33, .65, ...) is the router's address on that VLAN.",
    "",
    "## Summary routes",
    "",
    "| Site | Summary |",
    "| --- | --- |",
    ...sum,
    "| all branches and HQ (sites 0–40) | 10.66.0.0/18 (covers 0–63, so it also covers the unused sites 41–63) |",
    "| WAN links | 10.66.250.0/24 |",
    "",
    "## Every subnet",
    "",
    "| Site | Zone | VLAN | Network | Mask | First host | Last host | Broadcast | Usable |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows,
    "",
    "## WAN links (HQ to each branch)",
    "",
    "| Link | Network | HQ side | Branch side | Broadcast |",
    "| --- | --- | --- | --- | --- |",
    ...wanRows,
    "",
  ].join("\n");
}

function v6Markdown(p: Plan): string {
  return [
    "# Valmora IPv6 address plan",
    "",
    "Block: fd66::/32 (the lab's unique local block in SCOPE.md), standing in for Valmora's own allocation.",
    "fd66::/32 fixes the first two groups (fd66:0000). The third group is the site, written as its number (branch 17 = fd66:0:17::/48), and the fourth group is the zone.",
    "One /64 per zone: the subnet ID is the zone's VLAN number, the same zone order as the IPv4 plan (branch 17's ATMs = fd66:0:17:30::/64).",
    "",
    "## How one branch summarises",
    "",
    "Branch 17's eight zones, fd66:0:17:10::/64 to fd66:0:17:80::/64, all share the first 48 bits fd66:0000:0017, so one route, fd66:0:17::/48, covers them. Every site is one /48, and all of Valmora is fd66::/32.",
    "",
    "## Link-local and unique local addresses",
    "",
    "- **Link-local (fe80::/10):** every IPv6 interface makes one by itself. It works only on its own link and is never routed. Routers use it as the next hop and for neighbour discovery and router advertisements; the plan doesn't assign them.",
    "- **Unique local (fc00::/7, in practice fd00::/8):** private addresses that are routed inside the organisation but never on the internet, like 10.0.0.0/8 in IPv4. The plan's fd66::/32 is one.",
    "- **Global unicast (2000::/3):** what a real bank would get from its registry; the lab doesn't use it because it is sealed.",
    "",
    "## Sites",
    "",
    "| Site | /48 |",
    "| --- | --- |",
    ...p.sites.map((s) => `| ${s.name} | ${s.v6} |`),
    "",
    "## Every subnet",
    "",
    "| Site | Zone | VLAN | IPv6 /64 | IPv4 /27 |",
    "| --- | --- | --- | --- | --- |",
    ...p.prefixes.map((x) => `| ${x.site} | ${x.zone} | ${x.vlan} | ${x.v6} | ${x.v4} |`),
    "",
  ].join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const plan = buildPlan();
  const problems = checkPlan(plan);
  if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
  const dir = new URL("../../../step-02-address-plan-and-subnetting/", import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL("plan-ipv4.md", dir), v4Markdown(plan));
  writeFileSync(new URL("plan-ipv6.md", dir), v6Markdown(plan));
  writeFileSync(new URL("plan.json", dir), JSON.stringify(plan, null, 2) + "\n");
  console.log(`Plan written: ${plan.sites.length} sites, ${plan.prefixes.length} zone prefixes, ${plan.wan.length} WAN links. No overlaps; every site summarises.`);
}
