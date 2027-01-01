// Score a JSONL file of reported emails and print the decision tally. Usage:
//   node --experimental-strip-types run.ts ../../sentinel/test/samples/lures.jsonl
import { readFileSync } from "node:fs";
import { triage, type Email, type Label } from "./triage.ts";

const path = process.argv[2];
if (!path) { console.error("usage: run.ts <lures.jsonl>"); process.exit(2); }
const lines = readFileSync(path, "utf8").split("\n").filter((l) => l.trim());
let tp = 0, fp = 0, tn = 0, fn = 0;
const tally: Record<string, number> = { block: 0, "human-review": 0, warn: 0, deliver: 0 };
for (const line of lines) {
  const rec = JSON.parse(line) as Email & { label?: Label };
  const t = triage(rec);
  tally[t.decision]++;
  // "caught" = not delivered silently (block/human-review/warn). Treat deliver as "let through".
  const flagged = t.decision !== "deliver";
  if (rec.label === "phishing") flagged ? tp++ : fn++;
  else if (rec.label === "benign") flagged && t.decision === "block" ? fp++ : tn++; // only a BLOCK hurts a real mail
}
console.log("decisions:", tally);
console.log(`phishing caught (flagged): ${tp}, missed (delivered): ${fn}`);
console.log(`benign wrongly BLOCKED: ${fp}`);
