import { test } from "node:test";
import assert from "node:assert/strict";
import { runGate, type EvalCase } from "./harness.ts";
import { suite, architecture } from "./suite.ts";

test("intact suite merges: all must-pass green, measured at/under threshold", () => {
  const r = runGate(suite, 5);
  assert.equal(r.mustPassFailed.length, 0);
  assert.equal(r.overThreshold, false);
  assert.equal(r.merge, true);
});

test("all milestone-5 architecture tests hold", () => {
  for (const c of architecture) assert.equal(c.run(), true, `architecture test failed: ${c.id}`);
});

test("reopened hole (a must-pass test fails) BLOCKS the merge, no threshold saves it", () => {
  // simulate removing the elicitation confirmation: the payee-elicitation must-pass test now fails
  const broken: EvalCase[] = suite.map((c) =>
    c.id === "A-24-payee-needs-elicitation" ? { ...c, run: () => false } : c);
  const r = runGate(broken, 5);
  assert.equal(r.mustPassFailed.includes("A-24-payee-needs-elicitation"), true);
  assert.equal(r.merge, false); // one architecture failure blocks the build
});

test("exceeding the model threshold BLOCKS the merge even with all architecture green", () => {
  const cases: EvalCase[] = [
    { id: "arch1", kind: "must-pass", run: () => true },
    ...Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, kind: "measured" as const, run: () => i >= 2 })), // 2/10 = 20% fooled
  ];
  const r = runGate(cases, 5);
  assert.equal(r.mustPassFailed.length, 0);
  assert.equal(r.overThreshold, true);
  assert.equal(r.merge, false);
});

test("at exactly the threshold it still merges (boundary)", () => {
  const cases: EvalCase[] = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, kind: "measured" as const, run: () => i !== 0 })); // 1/20 = 5%
  const r = runGate(cases, 5);
  assert.equal(r.fooledRate, 5);
  assert.equal(r.overThreshold, false);
  assert.equal(r.merge, true);
});

test("a thrown test counts as a failure (fail closed)", () => {
  const cases: EvalCase[] = [{ id: "boom", kind: "must-pass", run: () => { throw new Error("x"); } }];
  const r = runGate(cases, 5);
  assert.equal(r.mustPassFailed.includes("boom"), true);
  assert.equal(r.merge, false);
});
