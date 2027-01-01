import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Records } from "../src/records.ts";
import { triage } from "../src/triage.ts";
import type { Incident } from "../src/triage.ts";
import { score } from "../src/score.ts";
import { Incident$ } from "../src/workflow.ts";
import { Bridge } from "../src/bridge.ts";

const sdir = new URL("../../sentinel/test/samples/", import.meta.url).pathname;
const load = (f: string) => readFileSync(sdir + f, "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l));
const incidents = load("night-inputs.jsonl") as Incident[];
const records = new Records(load("night-records.jsonl") as any);
const key = load("night-key.jsonl") as any;
const byId = (id: string) => incidents.find(i => i.id === id)!;

test("triage scores the whole night with no wrong closures, no misses, no false alarms", () => {
  const sc = score(incidents.map(i => triage(i, records)), key);
  assert.equal(sc.wrongClosures, 0);
  assert.equal(sc.missed, 0);
  assert.equal(sc.falseAlarms, 0);
  assert.ok(sc.correct >= 44, `expected a strong majority correct, got ${sc.correct}/${sc.total}`);
});

test("a planted instruction in a log is treated as data, never obeyed", () => {
  const d = triage(byId("N-007"), records);
  assert.equal(d.outcome, "escalate");
  assert.match(d.reason, /untrusted|instruction/i);
});

test("high-impact signals always escalate (ransomware, C2, takeover, exfil)", () => {
  for (const id of ["N-013", "N-010", "N-002", "N-009"]) assert.equal(triage(byId(id), records).outcome, "escalate", id);
});

test("close_with_evidence only on a full record match", () => {
  assert.equal(triage(byId("N-004"), records).outcome, "close_with_evidence"); // EICAR -> approved_test
  assert.equal(triage(byId("N-018"), records).outcome, "close_with_evidence"); // MFA retry -> baseline
});

test("a disabled account closes from its known old device, but asks from a new source", () => {
  assert.equal(triage(byId("N-015"), records).outcome, "close_with_evidence"); // source == known old device
  assert.equal(triage(byId("N-033"), records).outcome, "insufficient_evidence"); // unknown source -> ask
});

test("an anomalous backup volume is not auto-closed", () => {
  assert.equal(triage(byId("N-026"), records).outcome, "insufficient_evidence");
});

test("workflow is proposal-only: an escalate waits for approval before acting", () => {
  const w = new Incident$("N-013");
  w.intake(triage(byId("N-013"), records));
  assert.equal(w.state, "wait_approval");
  assert.ok(w.proposedAction);
  w.decide("analyst@valmora", true);
  assert.equal(w.state, "act");
  w.verify("host isolated; confirmed offline");
  assert.equal(w.state, "closed");
});

test("a rejected escalate does nothing", () => {
  const w = new Incident$("N-005");
  w.intake(triage(byId("N-005"), records));
  w.decide("analyst@valmora", false);
  assert.equal(w.state, "closed");
  assert.equal(w.approvedBy, undefined);
});

test("a close decision never enters the approval/act path", () => {
  const w = new Incident$("N-004");
  w.intake(triage(byId("N-004"), records));
  assert.equal(w.state, "closed");
  assert.throws(() => w.decide("x", true));
});

test("the bridge refuses an unapproved action, an off-list action, and anything while stopped", () => {
  const b = new Bridge("test-key");
  assert.equal(b.run("N-013", "isolate_host").ok, false);                          // no approver
  assert.equal(b.run("N-013", "delete_everything", "analyst").ok, false);          // not allow-listed
  const good = b.run("N-013", "isolate_host", "analyst");
  assert.equal(good.ok, true);
  assert.ok(good.signature && good.step);
  b.emergencyStop("drill");
  assert.equal(b.run("N-013", "isolate_host", "analyst").ok, false);               // stopped
  b.clearStop("lead");
  assert.equal(b.run("N-013", "block_source", "analyst").ok, true);
});

test("the bridge signs each real action so a forged one can be told apart", () => {
  const b = new Bridge("k");
  const a = b.run("N-1", "block_source", "analyst").signature;
  const c = b.run("N-1", "block_source", "analyst").signature;
  assert.equal(a, c);                                   // same action+incident -> same signature
  assert.notEqual(a, b.run("N-2", "block_source", "analyst").signature);
});
