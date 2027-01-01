// Replay a fixture (or several) past all rules and print the alert counts. Usage:
//   node --experimental-strip-types run.ts fixtures/normal-day.jsonl fixtures/drill-replay.jsonl
import { readFileSync } from "node:fs";
import { runAll, type Ev } from "./engine.ts";

const paths = process.argv.slice(2);
if (!paths.length) { console.error("usage: run.ts <events.jsonl> [more.jsonl ...]"); process.exit(2); }
const events: Ev[] = [];
for (const p of paths) for (const line of readFileSync(p, "utf8").split("\n")) if (line.trim()) events.push(JSON.parse(line));

const res = runAll(events);
console.log(`events: ${events.length}`);
for (const [rule, alerts] of Object.entries(res)) console.log(`${rule}: ${alerts.length} alert(s)`);
