import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { runAll, type Ev } from "./engine.ts";

const here = dirname(fileURLToPath(import.meta.url));
const load = (f: string): Ev[] => readFileSync(join(here, "fixtures", f), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const normal = load("normal-day.jsonl");
const drill = load("drill-replay.jsonl");

test("alert fatigue: broad rule floods on a normal day, tuned rule stays silent", () => {
  const r = runAll(normal);
  assert.ok(r["broad-new-port-t1046"].length >= 50, `broad should flood, got ${r["broad-new-port-t1046"].length}`);
  assert.equal(r["port-sweep-t1046"].length, 0, "tuned rule must not fire on a normal day");
});

test("alert fatigue: tuned rule catches the real sweep with ONE alert where broad raises many", () => {
  const r = runAll(drill);
  assert.equal(r["port-sweep-t1046"].length, 1, "tuned: one alert for the sweep");
  assert.ok(r["broad-new-port-t1046"].length >= 20, "broad: many alerts for the same sweep");
});

test("AI-agent breadth fires on the drill, not on a normal day", () => {
  assert.equal(runAll(drill)["ai-agent-breadth-t1595"].length, 1);
  assert.equal(runAll(normal)["ai-agent-breadth-t1595"].length, 0);
});

test("rewrite-and-retry fires on the drill, not on a normal day", () => {
  assert.equal(runAll(drill)["ai-agent-retry-t1190"].length, 1);
  assert.equal(runAll(normal)["ai-agent-retry-t1190"].length, 0);
});

test("fast credential use fires on the drill, not on a normal day", () => {
  assert.equal(runAll(drill)["ai-agent-fast-credential-use-t1078"].length, 1);
  assert.equal(runAll(normal)["ai-agent-fast-credential-use-t1078"].length, 0);
});

test("model-API egress: the foothold is flagged, Sentinel bridge and support worker are not", () => {
  assert.equal(runAll(drill)["ai-model-api-egress-t1071"].length, 1);
  assert.equal(runAll(normal)["ai-model-api-egress-t1071"].length, 0);
});

test("every AI-agent behaviour rule catches the drill (no misses)", () => {
  const r = runAll(drill);
  for (const rule of ["ai-agent-breadth-t1595", "ai-agent-retry-t1190", "ai-agent-fast-credential-use-t1078", "ai-model-api-egress-t1071", "port-sweep-t1046"])
    assert.ok(r[rule].length >= 1, `${rule} missed the drill`);
});
