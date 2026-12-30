// Exports every prefix in NetBox to step-02-address-plan-and-subnetting/evidence/netbox-prefixes.csv,
// the evidence that the plan is loaded. Usage: npm run export
import { mkdirSync, writeFileSync } from "node:fs";
import { api } from "./netbox.js";

const px = await api<{ results: { prefix: string; status: { value: string }; role: { name: string } | null; vlan: { vid: number } | null; scope: { slug?: string } | null; description: string }[] }>(
  "GET", "ipam/prefixes/?limit=0&ordering=prefix");
const rows = px.results.map((p) => [p.prefix, p.status.value, p.role?.name ?? "", p.vlan?.vid ?? "", p.scope?.slug ?? "", p.description].join(","));
const dir = new URL("../../../step-02-address-plan-and-subnetting/evidence/", import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL("netbox-prefixes.csv", dir), ["prefix,status,role,vlan,site,description", ...rows].join("\n") + "\n");
console.log(`Exported ${rows.length} prefixes to step-02-address-plan-and-subnetting/evidence/netbox-prefixes.csv`);
