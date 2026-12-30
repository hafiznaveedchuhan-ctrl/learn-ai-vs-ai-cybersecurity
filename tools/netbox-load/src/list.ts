// Lists one site's prefixes from NetBox. Usage: npm run list -- br17
import { api } from "./netbox.js";

const slug = process.argv[2] ?? "br17";
const site = await api<{ results: { id: number; name: string }[] }>("GET", `dcim/sites/?slug=${encodeURIComponent(slug)}`);
const s = site.results[0];
if (!s) { console.error(`No site ${slug} in NetBox`); process.exit(1); }
const px = await api<{ results: { prefix: string; role: { name: string } | null; vlan: { vid: number } | null; status: { value: string } }[] }>(
  "GET", `ipam/prefixes/?site_id=${s.id}&limit=0&ordering=prefix`);
console.log(`${s.name}:`);
for (const p of px.results) console.log(`  ${p.prefix.padEnd(22)} ${(p.role?.name ?? "").padEnd(9)} vlan ${p.vlan?.vid ?? "-"}  ${p.status.value}`);
