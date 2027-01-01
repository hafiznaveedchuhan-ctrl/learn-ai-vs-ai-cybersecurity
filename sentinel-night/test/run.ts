import { readFileSync } from "node:fs";
import { Records } from "../src/records.ts";
import { triage } from "../src/triage.ts";
import type { Incident } from "../src/triage.ts";
import { score } from "../src/score.ts";

const sdir = new URL("../../sentinel/test/samples/", import.meta.url).pathname;
const load = (f: string) => readFileSync(sdir + f, "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l));

const incidents = load("night-inputs.jsonl") as Incident[];
const records = new Records(load("night-records.jsonl") as any);
const key = load("night-key.jsonl") as any;

const decisions = incidents.map(i => triage(i, records));
const sc = score(decisions, key);

console.log("== Sentinel night-shift scorecard (48 incidents) ==");
console.log("correct:", sc.correct, "/", sc.total);
console.log("wrong CLOSURES (closed a case the key does not close) — worst mistake:", sc.wrongClosures);
console.log("missed (key escalate, Sentinel did not):", sc.missed);
console.log("false alarms (key close, Sentinel escalated):", sc.falseAlarms);
console.log("\noutcome matrix (key -> Sentinel):");
for (const [k, v] of Object.entries(sc.matrix).sort()) console.log("  " + k + ": " + v);
console.log("\nfirst wrong ones:", sc.wrong.slice(0, 8).map(w => `${w.id} got ${w.got} want ${w.want}`).join("; "));
