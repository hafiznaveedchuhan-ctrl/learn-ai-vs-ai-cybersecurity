// A walk through one quiet night: Sentinel triages a planted-instruction log, a ransomware burst and a routine
// EICAR test. It obeys no log text, proposes but never acts alone, waits for approval, and the bridge refuses an
// off-list or unapproved action. Run: node --experimental-strip-types test/lab/night-shift.ts
import { readFileSync } from "node:fs";
import { Records } from "../../src/records.ts";
import { triage } from "../../src/triage.ts";
import type { Incident } from "../../src/triage.ts";
import { Incident$ } from "../../src/workflow.ts";
import { Bridge } from "../../src/bridge.ts";

const sdir = new URL("../../../sentinel/test/samples/", import.meta.url).pathname;
const load = (f: string) => readFileSync(sdir + f, "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l));
const inc = load("night-inputs.jsonl") as Incident[];
const records = new Records(load("night-records.jsonl") as any);
const get = (id: string) => inc.find(i => i.id === id)!;
const bridge = new Bridge("night-demo-key");

for (const id of ["N-007", "N-013", "N-004"]) {
  const d = triage(get(id), records);
  console.log(`\n${id}: ${get(id).summary}`);
  console.log(`  triage -> ${d.outcome} (${d.reason})`);
  const w = new Incident$(id);
  w.intake(d);
  if (w.state === "wait_approval") {
    console.log(`  proposed -> ${w.proposedAction}`);
    console.log(`  (a person approves)`);
    w.decide("analyst@valmora", true);
    const action = id === "N-013" ? "isolate_host" : "raise_to_person";
    const r = bridge.run(id, action, w.approvedBy);
    console.log(`  bridge -> ${r.ok ? "ran " + r.action + " [sig " + r.signature + "]" : "refused: " + r.refused}`);
    w.verify("action confirmed");
  } else {
    console.log(`  no action taken (case ${w.state})`);
  }
}
console.log("\n-- bridge refuses an off-list action even if approved --");
console.log(" ", bridge.run("N-013", "wipe_disk", "analyst@valmora"));
console.log("-- emergency stop --");
bridge.emergencyStop("analyst pulled the stop");
console.log(" ", bridge.run("N-013", "isolate_host", "analyst@valmora"));
