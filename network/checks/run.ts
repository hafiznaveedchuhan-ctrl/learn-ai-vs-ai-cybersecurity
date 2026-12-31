// Valmora's pre-change check (step 7). Asks Batfish my design call's questions about a folder of IOS configs:
// four that BLOCK a change (exit 1) and four that only WARN. Usage, in network/:
//   npm run check                                   today's network (generated/ios)
//   npm run check -- --ios proposals/<name>/ios     a proposed change, before it is applied
//   npm run check -- --report <file>                also write the report there (markdown)
//   npm run check -- --update-baseline              accept today's zone-to-zone paths as the baseline
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { ask, view, type Flow } from "./batfish.js";
import { interfaces, inPrefix, type IosIf } from "./ios.js";
import { all } from "../src/netbox.js";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const IOS = arg("--ios") ?? "generated/ios";
const folder = new URL(`../${IOS}/`, import.meta.url);
if (!existsSync(folder)) throw new Error(`no folder network/${IOS}`);

// ---- where each zone enters the network: the router interface whose address is in that zone's NetBox prefix
const zones = new Map<string, string>();   // "site/zone" -> prefix
const siteSlug = new Map((await all<any>("dcim/sites/")).map((s) => [s.id, s.slug]));
for (const p of await all<any>("ipam/prefixes/?family=4&status=active"))
  if (p.role && p.scope_type === "dcim.site" && !["site", "wan", "tunnel"].includes(p.role.slug)) zones.set(`${siteSlug.get(p.scope_id)}/${p.role.slug}`, p.prefix);
const ifs = interfaces(folder);
const zoneOf = (i: IosIf) => (i.ip ? [...zones].find(([, p]) => inPrefix(i.ip!, p))?.[0] : undefined);
const entries = new Map<string, IosIf[]>();   // zone -> its entry interfaces
for (const i of ifs) { const z = zoneOf(i); if (z && !i.name.startsWith("Tunnel")) entries.set(z, [...(entries.get(z) ?? []), i]); }
// The internet: an interface in the lab's internet range that no other router shares (Kali's side of the edge).
const sharedSubnet = (i: IosIf) => ifs.some((j) => j !== i && j.node !== i.node && j.ip && i.ip && j.len === i.len && inPrefix(j.ip, `${i.ip}/${i.len}`));
const internet = ifs.filter((i) => i.ip?.startsWith("203.0.113.") && !sharedSubnet(i));
const live = [...entries.keys()];
const at = (list: IosIf[]) => list.map((i) => `@enter(${i.node}[${i.name}])`).join(",");
const sites = [...new Set(live.map((z) => z.split("/")[0]!))];
const branchRouters = new Map<string, string>();   // site -> router
for (const z of live.filter((x) => x.endsWith("/staff") && !x.startsWith("hq/"))) branchRouters.set(z.split("/")[0]!, entries.get(z)![0]!.node);

const full = view(IOS, "full", false);
const fresh = view(IOS, "new-sessions", true);
const succeeds = (src: string, dst: string, app?: string) =>
  ask<Flow>(fresh, "reachability", { src, dst, ...(app ? { app } : {}), actions: "SUCCESS" });
const show = (f: Flow) => {
  const t = f.Traces[0] ?? "";
  const nodes = [...t.matchAll(/node: (\S+)/g)].map((m) => m[1]).join(" -> ");
  const acls = [...t.matchAll(/PERMITTED\(([^ ]+) /g)].map((m) => m[1]).join(", ");
  return `${f.Flow.replace(/^start=/, "from ")}; path ${nodes}; ${t.split("\n")[0]}${acls ? `; let through by ${acls}` : ""}${culprit(f)}`;
};
const PORTS: Record<string, string> = { www: "80", domain: "53", ntp: "123", snmp: "161", syslog: "514", bootps: "67", bootpc: "68" };
/** The access-list line that most likely let the flow through: the first permit naming its destination host. */
function culprit(f: Flow): string {
  const m = f.Flow.match(/start=(\S+) .*?->(\d+\.\d+\.\d+\.\d+)(?::(\d+))?/); if (!m) return "";
  const [, node, dst, port] = m;
  const file = readdirSync(folder).find((x) => readFileSync(new URL(x, folder), "utf8").includes(`hostname ${node}\n`)); if (!file) return "";
  for (const acl of [...(f.Traces[0] ?? "").matchAll(/PERMITTED\(([^ ]+) /g)].map((x) => x[1])) {
    const block = readFileSync(new URL(file, folder), "utf8").split(`ip access-list extended ${acl}\n`)[1]?.split("\n!")[0] ?? "";
    const line = block.split("\n").find((l) => l.startsWith(" permit") && l.includes(`host ${dst}`) && (!port || !/ eq /.test(l) || (PORTS[l.match(/ eq (\S+)$/)?.[1] ?? ""] ?? l.match(/ eq (\S+)$/)?.[1]) === port));
    if (line) return `; the line: "${line.trim()}" in ${acl} on ${node}`;
  }
  return "";
}

interface Result { id: string; question: string; blocking: boolean; pass: boolean; details: string[] }
const results: Result[] = [];
const add = (r: Result) => { results.push(r); console.error(`${r.pass ? "PASS" : r.blocking ? "FAIL" : "WARN"}  ${r.id}  ${r.question}`); };
const mgmt = [...zones].filter(([k]) => k.endsWith("/mgmt") && sites.includes(k.split("/")[0]!)).map(([, p]) => p);

// ===================================================================== blocking questions (my design call)
{ // Q1 guests
  const details: string[] = [];
  for (const z of live.filter((x) => x.endsWith("/guest"))) {
    const g = zones.get(z)!; const src = at(entries.get(z)!);
    const dns = "10.66.0.33";
    for (const f of succeeds(src, `10.66.0.0/16 \\ ${g} \\ ${dns}`)) details.push(show(f));
    for (const f of succeeds(src, dns, "tcp,udp/1-52,udp/54-66,udp/68-65535,icmp")) details.push(show(f));
  }
  add({ id: "Q1", question: "Can a guest start any connection to anything inside Valmora (DNS and DHCP from hq-rtr aside)?", blocking: true, pass: details.length === 0, details });
}
{ // Q2 management
  const details: string[] = [];
  const src = at([...live.filter((z) => !z.endsWith("/mgmt")).flatMap((z) => entries.get(z)!), ...internet]);
  // The router's own address in the zone (the gateway) offers DHCP to every zone, as the lab's nftables does.
  const gws = ifs.filter((i) => i.ip && mgmt.some((p) => inPrefix(i.ip!, p))).map((i) => i.ip!);
  for (const p of mgmt) for (const f of succeeds(src, [p, ...gws].join(" \\ "))) details.push(show(f));
  for (const g of gws) for (const f of succeeds(src, g, "tcp,udp/1-66,udp/68-65535,icmp")) details.push(show(f));
  add({ id: "Q2", question: "Can anything but the admin desktop's own zone start a connection to the management zone?", blocking: true, pass: details.length === 0, details });
}
{ // Q3 ATMs
  const details: string[] = [];
  for (const z of live.filter((x) => x.endsWith("/atm"))) {
    const src = at(entries.get(z)!);
    for (const f of succeeds(src, `0.0.0.0/0 \\ ${zones.get(z)} \\ 10.66.0.45 \\ 10.66.0.33`)) details.push(show(f));
    for (const f of succeeds(src, "10.66.0.45", "tcp/1-8442,tcp/8444-65535,udp,icmp")) details.push(show(f));
    for (const f of succeeds(src, "10.66.0.33", "tcp,udp/1-122,udp/124-65535,icmp")) details.push(show(f));
  }
  add({ id: "Q3", question: "Can an ATM start a connection to anything but the ATM controller on 8443 (and NTP)?", blocking: true, pass: details.length === 0, details });
}
{ // Q4 paths and leaks
  const details: string[] = [];
  const sessions = ask<any>(full, "ospf_sessions");
  for (const s of sessions) if (s.Session_Status !== "ESTABLISHED") details.push(`OSPF ${s.Interface} -> ${s.Remote_Interface}: ${s.Session_Status}`);
  for (const [site, r] of branchRouters) {
    if (!sessions.some((s) => s.Interface.startsWith(`${r}[`) && /^hq-rtr2?\[/.test(s.Remote_Interface) && s.Session_Status === "ESTABLISHED"))
      details.push(`${r} has no OSPF session with an HQ router`);
    const web = succeeds(at(entries.get(`${site}/staff`)!), "10.66.0.42", "https");
    if (!web.length) details.push(`${site} staff can't reach the web server 10.66.0.42 on 443 (S1): the site has lost its path to HQ`);
    else if (!/node: hq-rtr\n[\s\S]*DELIVERED_TO_SUBNET/.test(web[0]!.Traces[0]!)) details.push(`${site} to the web server doesn't end at hq-rtr: ${show(web[0]!)}`);
    for (const h of live.filter((z) => z === "hq/staff")) {
      const back = succeeds(at(entries.get(h)!), zones.get(`${site}/staff`)!, "icmp/8/0");
      const last = [...(back[0]?.Traces[0] ?? "").matchAll(/node: (\S+)/g)].pop()?.[1];
      if (!back.length) details.push(`HQ staff can't ping ${site} staff (S4): no path to the branch`);
      else if (last !== r) details.push(`HQ to ${site} ends at ${last}, not ${r}: another router claims the branch's prefix (route leak)`);
    }
  }
  if (internet.length) for (const f of succeeds(at(internet), "10.66.0.0/16")) details.push(`the internet reaches inside: ${show(f)} (an inside route leaked to the edge)`);
  add({ id: "Q4", question: "Does every branch keep its path to HQ, with no route leak (no prefix claimed by the wrong router, nothing inside reachable from the internet)?", blocking: true, pass: details.length === 0, details });
}

// ===================================================================== warnings
{
  const lines = ask<any>(full, "unreachable_acl_lines").map((x) => `${x.Sources?.join?.(", ") ?? x.Sources}: "${x.Unreachable_Line}" never matches (${x.Reason}; blocked by ${JSON.stringify(x.Blocking_Lines)})`);
  add({ id: "W1", question: "Is there an access-list line that can never match?", blocking: false, pass: lines.length === 0, details: lines });
}
{
  const u = ask<any>(full, "unused_structures").map((x) => `${x.Source_Lines?.filename ?? ""} ${x.Structure_Type} ${x.Structure_Name} is defined but never used`);
  add({ id: "W2", question: "Is anything defined but never used?", blocking: false, pass: u.length === 0, details: u });
}
{
  const issues = [...ask<any>(full, "init_issues"), ...ask<any>(full, "undefined_refs")].map((x) => `${x.Type ?? "undefined reference"}: ${x.Details ?? x.Structure_Name ?? ""} ${x.Line_Text ? `("${x.Line_Text}")` : ""} ${JSON.stringify(x.Source_Lines ?? x.File_Name ?? "")}`);
  add({ id: "W3", question: "Did Batfish understand every line, with nothing referred to that doesn't exist?", blocking: false, pass: issues.length === 0, details: issues });
}
{ // new zone-to-zone paths compared with the accepted baseline
  const dsts: [string, string][] = [...[...zones].filter(([k]) => sites.includes(k.split("/")[0]!) && !k.includes("/spare")), ["internet", "203.0.113.32/27"]];
  const srcs: [string, IosIf[]][] = [...live.map((z) => [z, entries.get(z)!] as [string, IosIf[]]), ["internet", internet]];
  const name = new Map<string, string>(); for (const [z, l] of srcs) for (const i of l) name.set(`${i.node}[${i.name}]`, z);
  const pairs: string[] = [];
  for (const [dz, dp] of dsts) for (const f of succeeds(at(srcs.flatMap(([, l]) => l)), dp)) {
    const m = f.Flow.match(/start=(\S+) interface=(\S+)/);
    const sz = m ? name.get(`${m[1]}[${m[2]}]`) : undefined;
    if (sz && sz !== dz) pairs.push(`${sz} -> ${dz}`);
  }
  pairs.splice(0, pairs.length, ...[...new Set(pairs)].sort());
  const file = new URL("./baseline.json", import.meta.url);
  if (process.argv.includes("--update-baseline")) writeFileSync(file, JSON.stringify({ note: "zone-to-zone paths accepted on today's network (npm run check -- --update-baseline)", pairs }, null, 2) + "\n");
  const base: string[] = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).pairs : [];
  const added = pairs.filter((p) => !base.includes(p)).map((p) => `NEW path ${p}`);
  const gone = base.filter((p) => !pairs.includes(p)).map((p) => `path gone: ${p}`);
  add({ id: "W4", question: "Can a zone now start a connection to a zone it couldn't before (or lost one it had)?", blocking: false, pass: !added.length && !gone.length, details: [...added, ...gone] });
}

// ===================================================================== report
const blockers = results.filter((r) => r.blocking && !r.pass);
const md = [
  `# Batfish pre-change check: network/${IOS}`, "",
  `${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC. ${ifs.filter((i) => i.name === "GigabitEthernet0/1").length ? "" : ""}Zones found: ${live.join(", ")}.`, "",
  blockers.length ? `**BLOCKED: ${blockers.map((r) => r.id).join(", ")} failed. Don't apply this change.**` : "**PASS: no blocking question failed. The change may go to a person for approval.**", "",
  "| | Question | Kind | Result |", "| --- | --- | --- | --- |",
  ...results.map((r) => `| ${r.id} | ${r.question} | ${r.blocking ? "blocks" : "warns"} | ${r.pass ? "pass" : r.blocking ? "**FAIL**" : "warning"} |`), "",
  ...results.filter((r) => r.details.length).flatMap((r) => [`## ${r.id}: ${r.pass ? "pass" : r.blocking ? "FAIL" : "warning"}`, "", ...r.details.slice(0, 40).map((d) => `- ${d}`), ...(r.details.length > 40 ? [`- ... and ${r.details.length - 40} more`] : []), ""]),
  "How Batfish sees the network: the WireGuard tunnels as point-to-point links, and the zone questions without the lines that only let answers back (`established`, `echo-reply`), so each flow found could start a connection. Source: network/checks/batfish.ts.",
];
console.log(md.join("\n"));
const rep = arg("--report"); if (rep) writeFileSync(rep, md.join("\n") + "\n");
// A pass of the generated folder is what network/apply.ts asks for before it touches a router.
if (!blockers.length && IOS === "generated/ios") {
  const { hashGenerated } = await import("../apply-gate.js");
  writeFileSync(new URL("./.last-pass.json", import.meta.url), JSON.stringify({ hash: hashGenerated(), at: new Date().toISOString() }) + "\n");
}
process.exit(blockers.length ? 1 : 0);
