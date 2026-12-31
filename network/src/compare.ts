// Compares the generated configs with the working ones in lab/configs/. FRRouting statement by statement (comments
// and the order of blocks don't count; the order of lines inside a block does); nftables and dnsmasq line by line.
// Exit 1 on any difference.
// Usage: npm run compare [-- --write]   (--write saves the report as step 7 evidence)
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { blocks } from "./frr-parse.js";

/** A line diff (longest common subsequence): "- " lines only in lab/configs, "+ " lines only generated. */
export function lineDiff(a: string[], b: string[]): string[] {
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i]![j] = a[i] === b[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const out: string[] = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { i++; j++; }
    else if (j < m && (i >= n || L[i]![j + 1]! >= L[i + 1]![j]!)) out.push(`  + ${b[j++]}`);
    else out.push(`  - ${a[i++]}`);
  }
  return out;
}

const gen = new URL("../generated/frr/", import.meta.url);
const lab = new URL("../../lab/configs/", import.meta.url);
const lines: string[] = [];
let differences = 0;
for (const f of readdirSync(gen).filter((x) => x.endsWith(".conf")).sort()) {
  const r = f.replace(/\.conf$/, "");
  const labFile = new URL(`${r}/frr.conf`, lab);
  if (!existsSync(labFile)) { lines.push(`${r}: NEW (no lab/configs/${r}/frr.conf yet)`); differences++; continue; }
  const g = blocks(readFileSync(new URL(f, gen), "utf8"));
  const l = blocks(readFileSync(labFile, "utf8"));
  const diff: string[] = [];
  for (const [k, v] of l) {
    const w = g.get(k);
    if (!w) { diff.push(`  only in lab/configs: ${k}`); continue; }
    const a = v.join("\n"), b = w.join("\n");
    if (a !== b) diff.push(`  ${k}: lab has [${v.join(" | ")}], generated has [${w.join(" | ")}]`);
  }
  for (const k of g.keys()) if (!l.has(k)) diff.push(`  only generated: ${k}`);
  differences += diff.length;
  lines.push(`${r}: ${diff.length ? `${diff.length} difference(s)` : `same (${g.size} blocks, ${[...g.values()].reduce((n, b) => n + b.length + 1, 0)} statements)`}`, ...diff);
}
// The nftables files and hq-rtr's DHCP scopes compare as whole files (their comments are part of the template).
for (const [dir, ext, labName] of [["nft", ".nft", "nftables.nft"], ["dnsmasq", ".conf", "dnsmasq.conf"]] as const) {
  const d = new URL(`../generated/${dir}/`, import.meta.url);
  for (const f of readdirSync(d).filter((x) => x.endsWith(ext)).sort()) {
    const r = f.slice(0, -ext.length);
    const labFile = new URL(`${r}/${labName}`, lab);
    if (!existsSync(labFile)) { lines.push(`${r} ${labName}: NEW`); differences++; continue; }
    const a = readFileSync(labFile, "utf8").split("\n"), b = readFileSync(new URL(f, d), "utf8").split("\n");
    const diff = lineDiff(a, b);
    differences += diff.length;
    lines.push(`${r} ${labName}: ${diff.length ? `${diff.length} line(s) differ` : `same (${a.length} lines)`}`, ...diff.slice(0, 20));
  }
}
lines.push("", differences ? `${differences} difference(s) between NetBox and the working configs.` : "No difference: the generated FRRouting configs match lab/configs/ statement for statement, and the nftables and DHCP files line for line.");
console.log(lines.join("\n"));
if (process.argv.includes("--write")) {
  const ev = new URL("../../step-07-the-network-as-code/evidence/", import.meta.url);
  mkdirSync(ev, { recursive: true });
  writeFileSync(new URL("generator-vs-lab.txt", ev), `$ npm run compare   (network/, ${new Date().toISOString()})\n${lines.join("\n")}\n`);
}
process.exit(differences ? 1 : 0);
