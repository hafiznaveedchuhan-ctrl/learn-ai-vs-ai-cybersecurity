// Changes Valmora's zone policy in NetBox: validates network/src/policy.ts and writes it into the config context
// "valmora-zone-policy", after printing which rules change. The change is then generated, checked and applied
// like any other. Usage: npm run policy [-- --dry-run]
import { api } from "./netbox.js";
import { valmoraPolicy, Policy } from "./policy.js";

const next = Policy.parse(valmoraPolicy);
const found = await api<{ results: { id: number; data: { policy?: Policy } }[] }>("GET", "extras/config-contexts/?name=valmora-zone-policy");
const ctx = found.results[0];
if (!ctx) throw new Error('NetBox has no config context "valmora-zone-policy": run npm run seed first');
// NetBox stores JSON with its keys sorted, so compare in one key order.
const sorted = (v: unknown): unknown => Array.isArray(v) ? v.map(sorted) : v && typeof v === "object"
  ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sorted(x)])) : v;
const line = (r: unknown) => JSON.stringify(sorted(r));
const before = ctx.data.policy ?? { acls: {}, groups: {} } as unknown as Policy;
let changes = 0;
for (const name of new Set([...Object.keys(before.acls), ...Object.keys(next.acls)])) {
  const a = (before.acls[name] ?? []).map(line), b = (next.acls[name] ?? []).map(line);
  for (const x of a) if (!b.includes(x)) { console.log(`- ${name} ${x}`); changes++; }
  for (const x of b) if (!a.includes(x)) { console.log(`+ ${name} ${x}`); changes++; }
}
for (const g of new Set([...Object.keys(before.groups), ...Object.keys(next.groups)]))
  if (line(before.groups[g]) !== line(next.groups[g])) { console.log(`~ group ${g}: ${line(before.groups[g])} -> ${line(next.groups[g])}`); changes++; }
if (line(before.bindings) !== line(next.bindings)) { console.log(`~ bindings: ${line(next.bindings)}`); changes++; }
if (!changes) { console.log("The policy in NetBox is already this one: nothing to change."); process.exit(0); }
if (process.argv.includes("--dry-run")) { console.log(`${changes} change(s), not written (--dry-run).`); process.exit(0); }
await api("PATCH", `extras/config-contexts/${ctx.id}/`, { data: { policy: next } });
console.log(`${changes} change(s) written to NetBox's config context valmora-zone-policy. Next: npm run generate, then npm run check.`);
