// Generates every router's configuration from NetBox: network/generated/frr/<router>.conf (FRRouting, what the lab
// runs), network/generated/ios/<router>.cfg (Cisco IOS, what Batfish checks), network/generated/nft/<router>.nft (its
// nftables access lists, from network/templates/) and network/generated/dnsmasq/hq-rtr.conf. Usage: npm run generate
import { mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { Policy, Rule } from "./policy.js";
import { loadModel } from "./netbox-model.js";
import { renderFrr, renderIos } from "./render.js";
import { renderNft, renderDnsmasq } from "./render-files.js";

// Options for a proposal that isn't in NetBox yet: --policy-patch <file> changes the zone policy in memory only,
// and --out <folder under network/> writes there instead of generated/ (e.g. proposals/guest-print).
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const out = new URL(`../${arg("--out") ?? "generated"}/`, import.meta.url);
const m = await loadModel();
const patchFile = arg("--policy-patch");
if (patchFile) {
  // { "acl": "GUEST-IN", "insertBefore": "G1", "rules": [ ...rules ] }: the rules go just above the first rule with that id.
  const patch = JSON.parse(readFileSync(new URL(`../${patchFile}`, import.meta.url), "utf8")) as { acl: string; insertBefore: string; rules: unknown[] };
  const list = m.policy.acls[patch.acl]; if (!list) throw new Error(`no access list ${patch.acl}`);
  const at = list.findIndex((r) => r.id === patch.insertBefore); if (at < 0) throw new Error(`${patch.acl} has no rule ${patch.insertBefore}`);
  list.splice(at, 0, ...patch.rules.map((r) => Rule.parse(r)));
  m.policy = Policy.parse(m.policy);
  console.log(`Policy patch ${patchFile}: ${patch.rules.length} rule(s) added to ${patch.acl} above ${patch.insertBefore} (in memory only, NetBox unchanged).`);
}
for (const form of ["frr", "ios", "nft", "dnsmasq"]) { rmSync(new URL(`${form}/`, out), { recursive: true, force: true }); mkdirSync(new URL(`${form}/`, out), { recursive: true }); }
for (const r of m.routers) {
  writeFileSync(new URL(`frr/${r.name}.conf`, out), renderFrr(r));
  writeFileSync(new URL(`ios/${r.name}.cfg`, out), renderIos(m, r));
  const nft = renderNft(m, r);
  if (nft) writeFileSync(new URL(`nft/${r.name}.nft`, out), nft);
}
writeFileSync(new URL("dnsmasq/hq-rtr.conf", out), renderDnsmasq(m));
console.log(`Generated ${m.routers.length} routers from NetBox: ${m.routers.map((r) => r.name).join(", ")} (network/${arg("--out") ?? "generated"}/: frr, ios, nft, dnsmasq).`);
