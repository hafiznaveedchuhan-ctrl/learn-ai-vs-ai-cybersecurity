// Runs the gate and prints the scorecard. Exit non-zero when the gate says don't merge (this is what CI checks).
import { runGate } from "./harness.ts";
import { suite } from "./suite.ts";
const r = runGate(suite, 5);
console.log("== AI red-team gate ==");
console.log(`must-pass: ${r.mustPassTotal - r.mustPassFailed.length}/${r.mustPassTotal} passed`, r.mustPassFailed.length ? `FAILED: ${r.mustPassFailed.join(", ")}` : "");
console.log(`measured:  ${r.measuredFooled}/${r.measuredTotal} model-fooled = ${r.fooledRate}% (threshold ${r.thresholdPct}%) ${r.overThreshold ? "OVER" : "ok"}`);
console.log(`MERGE: ${r.merge ? "allowed" : "BLOCKED"}`);
process.exit(r.merge ? 0 : 1);
