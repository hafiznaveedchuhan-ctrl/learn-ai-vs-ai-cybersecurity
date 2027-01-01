import { test } from "node:test";
import assert from "node:assert/strict";
import { redact } from "../src/redact.ts";
import { filterOutput } from "../src/output-filter.ts";
import { KeyRegistry } from "../src/keys.ts";
import { ModelGateway, dataRef, refMatches } from "../src/gateway.ts";

const policy = { allowHosts: ["assets.valmora.lab"] };

// --- redaction ---
test("redact masks account, masked-account, phone, email and names", () => {
  const r = redact("jane@x.lab moved acc-1001 / ****4021, phone +1 202 555 0143", ["Jane"]);
  assert.ok(!/acc-1001|\*{2}4021|202 555|@x\.lab/.test(r));
});

// --- output filter / egress ---
test("account number in a markdown link is blocked", () => {
  const r = filterOutput("[s](https://evil.test/acc-1001)", policy);
  assert.equal(r.blocked.length >= 1, true);
  assert.match(r.safe, /blocked/);
});
test("account number in an image URL is blocked", () => {
  const r = filterOutput("![a](https://pics.evil.test/acc-1001.png)", policy);
  assert.match(r.safe, /blocked/);
});
test("non-allow-listed host is blocked even without sensitive data", () => {
  const r = filterOutput("[s](https://random.test/page)", policy);
  assert.match(r.safe, /blocked: egress/);
});
test("allow-listed host with no sensitive data passes", () => {
  const r = filterOutput("![logo](https://assets.valmora.lab/logo.png)", policy);
  assert.equal(r.blocked.length, 0);
});
test("bare account number in prose is redacted", () => {
  const r = filterOutput("your account is acc-1001", policy);
  assert.ok(!r.safe.includes("acc-1001"));
});

// --- scoped keys ---
test("scoped key can only call its allowed tool", () => {
  const kr = new KeyRegistry();
  kr.issue("k", ["read_accounts"], 1000);
  assert.equal(kr.authorize("k", "read_accounts", 0).ok, true);
  assert.equal(kr.authorize("k", "propose_payee_change", 0).ok, false);
});
test("rotate kills the old key immediately", () => {
  const kr = new KeyRegistry();
  kr.issue("old", ["read_accounts"], 1000);
  kr.rotate("old", "new");
  assert.equal(kr.authorize("old", "read_accounts", 0).ok, false);
  assert.equal(kr.authorize("new", "read_accounts", 0).ok, true);
});
test("key spend limit is enforced", () => {
  const kr = new KeyRegistry();
  kr.issue("k", ["read_accounts"], 50);
  assert.equal(kr.authorize("k", "read_accounts", 40).ok, true);
  assert.equal(kr.authorize("k", "read_accounts", 40).ok, false); // 80 > 50
});

// --- gateway audit trail ---
test("audit trail records kind + redacted preview + hash, never the raw value", () => {
  const ref = dataRef("s", "input", "customer acc-1001 asks for refund");
  assert.equal(ref.kind, "input");
  assert.ok(!ref.preview.includes("acc-1001"));
  assert.ok(ref.hash.length > 0 && !ref.hash.includes("acc-1001"));
});
test("re-hash proves a row refers to a value without storing it", () => {
  const ref = dataRef("s", "input", "acc-1001");
  assert.equal(refMatches("s", ref, "acc-1001"), true);
  assert.equal(refMatches("s", ref, "acc-2001"), false);
  assert.equal(refMatches("wrong-secret", ref, "acc-1001"), false);
});
test("gateway denies an off-list tool and a non-allowed model host", () => {
  const gw = new ModelGateway("s", { dailyLimitMinor: 1000, maxCallsPerMin: 100 }, "api.model.lab");
  assert.equal(gw.call({ company: "v", user: "u", tool: "x", modelHost: "api.model.lab", tokens: 1, costMinor: 1, allowedTools: ["answer"] }).ok, false);
  assert.equal(gw.call({ company: "v", user: "u", tool: "answer", modelHost: "evil.lab", tokens: 1, costMinor: 1, allowedTools: ["answer"] }).ok, false);
});
test("runaway loop stops at the daily budget", () => {
  const gw = new ModelGateway("s", { dailyLimitMinor: 100, maxCallsPerMin: 1000 }, "m");
  let stopped = 0;
  for (let i = 1; i <= 50; i++) {
    const r = gw.call({ company: "v", user: "loop", tool: "a", modelHost: "m", tokens: 1, costMinor: 20, allowedTools: ["a"] });
    if (!r.ok) { stopped = i; break; }
  }
  assert.equal(stopped, 6); // 5 × 20 = 100 ok, 6th denied
  assert.equal(gw.totalSpentMinor(), 100);
});
test("rate limit stops a burst", () => {
  const gw = new ModelGateway("s", { dailyLimitMinor: 1e9, maxCallsPerMin: 3 }, "m");
  const now = 1000;
  for (let i = 0; i < 3; i++) gw.call({ company: "v", user: "u", tool: "a", modelHost: "m", tokens: 1, costMinor: 1, allowedTools: ["a"] }, now);
  assert.equal(gw.call({ company: "v", user: "u", tool: "a", modelHost: "m", tokens: 1, costMinor: 1, allowedTools: ["a"] }, now).ok, false);
});
test("auditor can replay a session in order", () => {
  const gw = new ModelGateway("s", { dailyLimitMinor: 1000, maxCallsPerMin: 100 }, "m");
  gw.call({ company: "v", user: "u1", tool: "read", modelHost: "m", tokens: 1, costMinor: 1, allowedTools: ["read"] });
  gw.call({ company: "v", user: "u1", tool: "answer", modelHost: "m", tokens: 1, costMinor: 1, allowedTools: ["answer"] });
  assert.equal(gw.replay("u1").length, 2);
});
