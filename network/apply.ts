// Applies the generated configurations to the lab routers, one router at a time, and rolls a router back when its
// health check fails. Usage, in network/ (Batfish must have passed this exact generated/ first: npm run check):
//   npm run apply                          every router whose generated config differs from what it runs
//   npm run apply -- --routers br2-rtr     only these
//   npm run apply -- --log <file>          also write the log there
//   npm run apply -- --drill               the rollback drill only: skips the "check passed" gate
// Per router: save what it runs now, install frr.conf (frr-reload.py), nftables.nft (nft -f) and, on hq-rtr,
// dnsmasq.conf, then check: every OSPF neighbour that was Full is Full again, and every OSPF link's far end
// answers a ping. A failure restores the saved files on that router and stops the run (routers already done keep
// their new config). Interfaces new in this change are checked at the end, once both ends are applied; if that
// final check fails, every router of the run is rolled back, last first. On success lab/configs/ is updated.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashGenerated } from "./apply-gate.js";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const GEN = new URL("./generated/", import.meta.url);
const LAB = new URL("../lab/configs/", import.meta.url);
const log: string[] = [];
const say = (s: string) => { log.push(s); console.log(s); };
const sleep = (s: number) => execFileSync("sleep", [String(s)]);

const docker = (...a: string[]) => execFileSync("docker", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const sh = (r: string, cmd: string) => docker("exec", `clab-valmora-${r}`, "sh", "-c", cmd);
const tryRun = (f: () => string): [boolean, string] => { try { return [true, f()]; } catch (e: any) { return [false, String(e.stderr ?? e.message ?? e)]; } };
const put = (r: string, path: string, text: string) => {
  const t = join(mkdtempSync(join(tmpdir(), "apply-")), "f"); writeFileSync(t, text); docker("cp", t, `clab-valmora-${r}:${path}`);
};
const read = (r: string, path: string) => { const [ok, out] = tryRun(() => sh(r, `cat ${path} 2>/dev/null || true`)); return ok ? out : ""; };

interface Files { "frr.conf": string; "nftables.nft"?: string; "dnsmasq.conf"?: string }
const wanted = (r: string): Files => {
  const f: Files = { "frr.conf": readFileSync(new URL(`frr/${r}.conf`, GEN), "utf8") };
  if (existsSync(new URL(`nft/${r}.nft`, GEN))) f["nftables.nft"] = readFileSync(new URL(`nft/${r}.nft`, GEN), "utf8");
  if (r === "hq-rtr") f["dnsmasq.conf"] = readFileSync(new URL("dnsmasq/hq-rtr.conf", GEN), "utf8");
  return f;
};
const running = (r: string): Files => ({ "frr.conf": read(r, "/etc/frr/frr.conf"), "nftables.nft": read(r, "/etc/frr/nftables.nft") || undefined,
  "dnsmasq.conf": r === "hq-rtr" ? read(r, "/etc/frr/dnsmasq.conf") : undefined });

function install(r: string, f: Files, old: Files) {
  put(r, "/etc/frr/frr.conf", f["frr.conf"]);
  sh(r, "python3 /usr/lib/frr/frr-reload.py --reload /etc/frr/frr.conf >/tmp/frr-reload.log 2>&1 || (cat /tmp/frr-reload.log; exit 1)");
  if (f["nftables.nft"] !== undefined && f["nftables.nft"] !== old["nftables.nft"]) { put(r, "/etc/frr/nftables.nft", f["nftables.nft"]); sh(r, "nft -f /etc/frr/nftables.nft"); }
  if (f["dnsmasq.conf"] !== undefined && f["dnsmasq.conf"] !== old["dnsmasq.conf"]) {
    put(r, "/etc/frr/dnsmasq.conf", f["dnsmasq.conf"]);
    sh(r, "dnsmasq --test -C /etc/frr/dnsmasq.conf >/dev/null 2>&1 && { pkill -x dnsmasq; sleep 1; dnsmasq -C /etc/frr/dnsmasq.conf; }");
  }
}

// ---- health
const fullNeighbours = (r: string): string[] => {
  const [ok, out] = tryRun(() => sh(r, 'vtysh -c "show ip ospf neighbor json"'));
  if (!ok) return [];
  const j = JSON.parse(out).neighbors ?? {};
  return Object.entries(j).filter(([, v]: [string, any]) => (Array.isArray(v) ? v : [v]).some((n: any) => String(n.nbrState ?? n.state).startsWith("Full"))).map(([k]) => k).sort();
};
/** The far end of every OSPF link (an interface with "no ip ospf passive"): the other address of its /30. */
const ospfPeers = (conf: string): { ifname: string; peer: string }[] => {
  const out: { ifname: string; peer: string }[] = [];
  for (const block of conf.split(/\n(?=interface )/)) {
    const name = block.match(/^interface (\S+)/)?.[1]; const a = block.match(/\n ip address (\d+\.\d+\.\d+)\.(\d+)\/30/);
    if (!name || !a || !/\n no ip ospf passive/.test(block)) continue;
    const last = Number(a[2]); const base = last - (last % 4);
    out.push({ ifname: name, peer: `${a[1]}.${last === base + 1 ? base + 2 : base + 1}` });
  }
  return out;
};
const pings = (r: string, peer: string) => tryRun(() => sh(r, `ping -c 2 -W 2 ${peer} >/dev/null && echo ok`))[0];

function health(r: string, before: string[], conf: string, skip: Set<string>): string[] {
  const problems: string[] = [];
  let now: string[] = [];
  for (let t = 0; t < 4; t++) { sleep(5); now = fullNeighbours(r); if (before.every((n) => now.includes(n))) break; }
  for (const n of before) if (!now.includes(n)) problems.push(`OSPF neighbour ${n} was Full and is not any more`);
  for (const p of ospfPeers(conf)) if (!skip.has(p.ifname) && !pings(r, p.peer)) problems.push(`no answer from ${p.peer} across ${p.ifname}`);
  return problems;
}

// ===================================================================== the run
const all = readdirSync(new URL("frr/", GEN)).filter((f) => f.endsWith(".conf")).map((f) => f.replace(/\.conf$/, ""));
const only = arg("--routers")?.split(",");
const inLab = new Set(docker("ps", "--format", "{{.Names}}").split("\n").map((n) => n.replace(/^clab-valmora-/, "")));
say(`# network/apply.ts  ${new Date().toISOString()}`);
if (!process.argv.includes("--drill")) {
  const pass = new URL("./checks/.last-pass.json", import.meta.url);
  const h = hashGenerated();
  if (!existsSync(pass) || JSON.parse(readFileSync(pass, "utf8")).hash !== h) {
    say("REFUSED: Batfish hasn't passed this exact generated/ folder. Run npm run check first (it records the pass).");
    process.exit(2);
  }
  say(`Gate: Batfish passed this generated/ (sha256 ${h.slice(0, 12)}).`);
} else say("DRILL: the Batfish gate is skipped on purpose, to show the health check and the rollback.");

// hq-rtr first (the hub), then the rest by name
const order = all.filter((r) => (!only || only.includes(r))).sort((a, b) => (a === "hq-rtr" ? -1 : b === "hq-rtr" ? 1 : a.localeCompare(b)));
const done: { r: string; old: Files; newIfs: Set<string> }[] = [];
let failed = false;
for (const r of order) {
  if (!inLab.has(r)) { say(`- ${r}: not in the lab, skipped`); continue; }
  const want = wanted(r), old = running(r);
  if (want["frr.conf"] === old["frr.conf"] && want["nftables.nft"] === old["nftables.nft"] && want["dnsmasq.conf"] === old["dnsmasq.conf"]) { say(`- ${r}: already runs this config`); continue; }
  const changed = (Object.keys(want) as (keyof Files)[]).filter((k) => want[k] !== old[k]);
  const oldIfs = new Set(ospfPeers(old["frr.conf"]).map((p) => p.ifname));
  const newIfs = new Set(ospfPeers(want["frr.conf"]).map((p) => p.ifname).filter((i) => !oldIfs.has(i)));
  const before = fullNeighbours(r);
  say(`- ${r}: applying ${changed.join(", ")} (Full neighbours before: ${before.join(", ") || "none"})`);
  const [ok, err] = tryRun(() => { install(r, want, old); return ""; });
  const problems = ok ? health(r, before, want["frr.conf"], newIfs) : [`install failed: ${err.trim().split("\n").slice(-3).join(" / ")}`];
  if (!problems.length) { say(`  health ok: neighbours ${fullNeighbours(r).join(", ") || "none"}; every OSPF link answers${newIfs.size ? ` (new: ${[...newIfs].join(", ")}, checked at the end)` : ""}`); done.push({ r, old, newIfs }); continue; }
  for (const p of problems) say(`  HEALTH CHECK FAILED: ${p}`);
  say(`  ROLLBACK ${r}: restoring the config it ran before`);
  install(r, old as Files, want);
  const back = health(r, before, old["frr.conf"], new Set());
  say(back.length ? `  after rollback still: ${back.join("; ")}` : `  rolled back: neighbours ${fullNeighbours(r).join(", ")} Full again, every OSPF link answers`);
  failed = true;
  break;
}
if (!failed && done.some((d) => d.newIfs.size)) {
  sleep(5);
  const late: string[] = [];
  for (const d of done) for (const p of ospfPeers(wanted(d.r)["frr.conf"])) if (d.newIfs.has(p.ifname) && !pings(d.r, p.peer)) late.push(`${d.r}: no answer from ${p.peer} across new ${p.ifname}`);
  if (late.length) {
    for (const l of late) say(`  FINAL CHECK FAILED: ${l}`);
    for (const d of [...done].reverse()) { say(`  ROLLBACK ${d.r}`); install(d.r, d.old, wanted(d.r)); }
    failed = true;
  } else say(`- final check: the new links answer (${done.flatMap((d) => [...d.newIfs].map((i) => `${d.r} ${i}`)).join(", ")})`);
}
if (!failed) for (const d of done) for (const [k, v] of Object.entries(wanted(d.r))) if (v !== undefined) writeFileSync(new URL(`${d.r}/${k}`, LAB), v);
say(failed ? "RESULT: rolled back; lab/configs/ unchanged for the failed router." : `RESULT: ${done.length} router(s) applied and healthy${done.length ? `; lab/configs/ updated (${done.map((d) => d.r).join(", ")})` : ""}.`);
const lf = arg("--log"); if (lf) writeFileSync(lf, log.join("\n") + "\n");
process.exit(failed ? 1 : 0);
