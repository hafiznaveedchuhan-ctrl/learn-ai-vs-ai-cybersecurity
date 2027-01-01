import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { History, Velocity, FailTracker, scoreLogin } from "../src/risk.ts";
import { PayeeRegistry, HoldQueue } from "../src/holdqueue.ts";
import type { Transfer } from "../src/holdqueue.ts";
import { findFanOut } from "../src/mule-query.ts";
import { sweep, loadEvents } from "../src/sweep.ts";

const dir = new URL("./samples/", import.meta.url).pathname;
const sdir = new URL("../../sentinel/test/samples/", import.meta.url).pathname;

function freshHist() {
  const h = new History();
  for (const e of loadEvents(readFileSync(sdir + "logins-normal.jsonl", "utf8")) as any[])
    if (e.result !== undefined) h.learn(e);
  return h;
}

// --- risk signals ---
test("a success from a new device after failures, with OTP relayed, scores high", () => {
  const h = new History(); const v = new Velocity(); const f = new FailTracker();
  h.learn({ ts: "2027-03-01T08:00:00Z", account: "A", device_id: "known", ip: "1", city: "Lahore", result: "success", mfa: "passed" });
  for (let i = 0; i < 4; i++) scoreLogin({ ts: `2027-03-12T02:0${i}:00Z`, account: "A", device_id: "new", ip: "x", city: "unknown", result: "wrong_password", mfa: "not_reached" }, h, v, f);
  const s = scoreLogin({ ts: "2027-03-12T02:05:00Z", account: "A", device_id: "new", ip: "x", city: "unknown", result: "success", mfa: "otp_relayed" }, h, v, f);
  assert.ok(s.score >= 5, `score ${s.score}`);
  assert.ok(s.reasons.includes("new device") && s.reasons.includes("OTP relayed"));
});
test("a normal success from a known device scores low", () => {
  const h = new History(); const v = new Velocity(); const f = new FailTracker();
  h.learn({ ts: "2027-03-01T08:00:00Z", account: "B", device_id: "phone", ip: "1", city: "Lahore", result: "success", mfa: "passed" });
  const s = scoreLogin({ ts: "2027-03-02T08:00:00Z", account: "B", device_id: "phone", ip: "1", city: "Lahore", result: "success", mfa: "passed" }, h, v, f);
  assert.equal(s.score, 0);
});
test("impossible travel is flagged", () => {
  const h = new History(); const v = new Velocity(); const f = new FailTracker();
  h.learn({ ts: "2027-03-02T08:00:00Z", account: "C", device_id: "d", ip: "1", city: "Karachi", result: "success", mfa: "passed" });
  const s = scoreLogin({ ts: "2027-03-02T08:30:00Z", account: "C", device_id: "d", ip: "1", city: "Dubai", result: "success", mfa: "passed" }, h, v, f);
  assert.ok(s.reasons.some(r => r.startsWith("impossible travel")));
});

// --- hold queue (design call 2: hold on 2+ signals) ---
test("one signal alone (honest new payee from usual phone) is not held", () => {
  const q = new HoldQueue(); const p = new PayeeRegistry();
  const d = q.decide({ ts: "2027-03-12T09:00:00Z", account: "A", to: "NEW", amount_pkr: 20000 }, p, false, Date.parse("2027-03-12T09:00:00Z"));
  assert.equal(d.action, "pass"); // only "new payee" => 1 signal
});
test("two signals (new payee + risky login) are held", () => {
  const q = new HoldQueue(); const p = new PayeeRegistry();
  const d = q.decide({ ts: "2027-03-12T09:00:00Z", account: "A", to: "NEW", amount_pkr: 20000 }, p, true, Date.parse("2027-03-12T09:00:00Z"));
  assert.equal(d.action, "hold");
});
test("two signals (new payee + large amount) are held even without a risky login", () => {
  const q = new HoldQueue(); const p = new PayeeRegistry();
  const d = q.decide({ ts: "2027-03-12T09:00:00Z", account: "A", to: "NEW", amount_pkr: 500000 }, p, false, Date.parse("2027-03-12T09:00:00Z"));
  assert.equal(d.action, "hold");
});
test("a known payee (added over 24h ago), normal amount, no risk, passes", () => {
  const q = new HoldQueue(); const p = new PayeeRegistry();
  p.add("A", "OLD", Date.parse("2027-03-01T00:00:00Z"));
  const d = q.decide({ ts: "2027-03-12T09:00:00Z", account: "A", to: "OLD", amount_pkr: 20000 }, p, false, Date.parse("2027-03-12T09:00:00Z"));
  assert.equal(d.action, "pass");
});
test("an approver can release or block a held transfer", () => {
  const q = new HoldQueue(); const p = new PayeeRegistry();
  q.decide({ ts: "2027-03-12T09:00:00Z", account: "A", to: "NEW", amount_pkr: 500000 }, p, true, Date.parse("2027-03-12T09:00:00Z"));
  assert.equal(q.held().length, 1);
  q.block(0, "approver-1");
  assert.equal(q.held().length, 0);
  assert.equal(q.all()[0].state, "blocked");
});

// --- fan-out query ---
test("fan-out finds an account paid by many senders in a window", () => {
  const ts = (m: number) => new Date(Date.parse("2027-03-12T03:00:00Z") + m * 60000).toISOString();
  const ts2: Transfer[] = [
    { ts: ts(0), account: "S1", to: "MULE", amount_pkr: 100 },
    { ts: ts(1), account: "S2", to: "MULE", amount_pkr: 100 },
    { ts: ts(2), account: "S3", to: "MULE", amount_pkr: 100 },
    { ts: ts(0), account: "S1", to: "FRIEND", amount_pkr: 100 },
  ];
  const rows = findFanOut(ts2, 10, 2);
  assert.equal(rows[0].account, "MULE");
  assert.equal(rows[0].senders, 3);
  assert.ok(!rows.some(r => r.account === "FRIEND")); // only 1 sender
});

// --- end to end on the real synthetic replay ---
test("the takeover replay raises a case in minutes and holds every attack transfer", () => {
  const { result } = sweep(loadEvents(readFileSync(sdir + "takeover-replay.jsonl", "utf8")), freshHist());
  assert.ok(result.firstCaseTs !== null);
  const mins = (Date.parse(result.firstCaseTs!) - Date.parse("2027-03-12T02:00:00Z")) / 60000;
  assert.ok(mins <= 15, `first case ${mins} min after start`);
  assert.equal(result.caseAccounts.length, 35);      // 35 accounts taken over (matches the key)
  assert.equal(result.transfersHeld, 105);           // all 105 attack transfers held
  assert.equal(result.transfersPassed, 0);
  assert.ok(result.mules.length >= 20);              // fan-out names the busy mule/wallet accounts
});
test("honest customers are not held by the combine-signals rule", () => {
  const honest = loadEvents(readFileSync(dir + "transfers-normal.jsonl", "utf8"));
  const payees = new PayeeRegistry();
  for (const t of honest as any[]) if (t.to.startsWith("SYN-PAYEE-")) payees.add(t.account, t.to, Date.parse("2027-03-10T00:00:00Z"));
  const { result } = sweep(honest, new History(), undefined, payees);
  assert.equal(result.transfersHeld, 0);
});
