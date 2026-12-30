// Loads Valmora's address plan (step-02-address-plan-and-subnetting/plan.json) into NetBox:
// one site per branch, a role per zone, a VLAN per zone per site, and every IPv4 and IPv6 prefix, scoped to its site.
// Safe to run again: it creates only what is missing. Usage: npm run load
import { readFileSync } from "node:fs";
import { api, ensure } from "./netbox.js";

interface Plan {
  sites: { name: string; number: number; v4: string; v6: string }[];
  prefixes: { site: string; zone: string; vlan: number; v4: string; v6: string }[];
  wan: { site: string; v4: string }[];
}

const plan = JSON.parse(readFileSync(new URL("../../../step-02-address-plan-and-subnetting/plan.json", import.meta.url), "utf8")) as Plan;
let created = 0;
const count = <T extends { created: boolean }>(r: T): T => { if (r.created) created++; return r; };

const siteIds = new Map<string, number>();
for (const s of plan.sites) {
  const label = s.number === 0 ? "Valmora HQ" : `Valmora Branch ${s.number}`;
  const r = count(await ensure("dcim/sites", { slug: s.name }, { name: label, slug: s.name, status: "active", description: `site ${s.number}: ${s.v4}, ${s.v6}` }));
  siteIds.set(s.name, r.id);
}

const roleIds = new Map<string, number>();
for (const zone of new Set(plan.prefixes.map((p) => p.zone).concat("wan", "site"))) {
  const r = count(await ensure("ipam/roles", { slug: zone }, { name: zone, slug: zone }));
  roleIds.set(zone, r.id);
}

const scope = (site: string) => ({ scope_type: "dcim.site", scope_id: siteIds.get(site)! });

for (const s of plan.sites) {
  for (const v of [s.v4, s.v6]) {
    count(await ensure("ipam/prefixes", { prefix: v }, { prefix: v, status: "container", role: roleIds.get("site"), ...scope(s.name), description: `${s.name} summary` }));
  }
}

for (const p of plan.prefixes) {
  const vlan = count(await ensure("ipam/vlans", { site_id: siteIds.get(p.site)!, vid: p.vlan }, { site: siteIds.get(p.site), vid: p.vlan, name: `${p.site}-${p.zone}`, status: "active", role: roleIds.get(p.zone) }));
  for (const v of [p.v4, p.v6]) {
    count(await ensure("ipam/prefixes", { prefix: v }, { prefix: v, status: p.zone.startsWith("spare") ? "reserved" : "active", role: roleIds.get(p.zone), vlan: vlan.id, ...scope(p.site), description: `${p.site} ${p.zone}` }));
  }
}

for (const w of plan.wan) {
  count(await ensure("ipam/prefixes", { prefix: w.v4 }, { prefix: w.v4, status: "active", role: roleIds.get("wan"), description: `WAN hq-${w.site}` }));
}

// The testing target: no two prefixes in NetBox overlap (a site's summary container holds its own zones, which is not an overlap).
const all = await api<{ results: { prefix: string; status: { value: string } }[] }>("GET", "ipam/prefixes/?limit=0&family=4");
const leaf = all.results.filter((p) => p.status.value !== "container").map((p) => p.prefix);
const { overlaps } = await import("../../subnet/src/ipv4.js");
const clashes: string[] = [];
for (let i = 0; i < leaf.length; i++) for (let j = i + 1; j < leaf.length; j++) if (overlaps(leaf[i]!, leaf[j]!)) clashes.push(`${leaf[i]} / ${leaf[j]}`);

console.log(`Loaded: ${plan.sites.length} sites, ${plan.prefixes.length} zones. ${created} objects created this run (0 means everything was already there).`);
console.log(clashes.length ? `OVERLAPS: ${clashes.join(", ")}` : `No two IPv4 prefixes overlap (${leaf.length} checked).`);
if (clashes.length) process.exit(1);
