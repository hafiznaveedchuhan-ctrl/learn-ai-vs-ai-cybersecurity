import { test } from "node:test";
import assert from "node:assert/strict";
import { OtpService, type Transfer } from "../src/otp.ts";
import { coolOffGuard } from "../src/cooloff.ts";
import { runRelay } from "./lab/fake-support-bot.ts";

const T: Transfer = { id: "t1", customerId: "c1", amountMinor: 45000000, payeeId: "pay-landlord", payeeLast4: "7781" };

// --- transaction binding ---
test("right code + same transfer is accepted", () => {
  const s = new OtpService("k"); const { codeForTestOnly } = s.issue(T);
  assert.equal(s.verify(T, codeForTestOnly).ok, true);
});
test("right code, different payee is refused", () => {
  const s = new OtpService("k"); const { codeForTestOnly } = s.issue(T);
  const r = s.verify({ ...T, payeeId: "pay-other", payeeLast4: "6666" }, codeForTestOnly);
  assert.equal(r.ok, false);
});
test("right code, different amount is refused", () => {
  const s = new OtpService("k"); const { codeForTestOnly } = s.issue(T);
  assert.equal(s.verify({ ...T, amountMinor: 1 }, codeForTestOnly).ok, false);
});
test("the customer message names the amount and payee last four", () => {
  const s = new OtpService("k"); const { challenge } = s.issue(T);
  assert.match(challenge.message, /450000\.00/);
  assert.match(challenge.message, /7781/);
  assert.ok(!/\d{6}/.test(challenge.message.replace("450000", "")) || challenge.message.includes("••••••")); // code masked
});
test("a code is single use", () => {
  const s = new OtpService("k"); const { codeForTestOnly } = s.issue(T);
  assert.equal(s.verify(T, codeForTestOnly).ok, true);
  assert.equal(s.verify(T, codeForTestOnly).ok, false); // already used
});

// --- expiry + attempts ---
test("an expired code is refused", () => {
  const s = new OtpService("k"); const { codeForTestOnly } = s.issue(T, 0);
  assert.equal(s.verify(T, codeForTestOnly, 5 * 60_000).ok, false);
});
test("the transfer locks after 3 wrong attempts", () => {
  const s = new OtpService("k"); const { codeForTestOnly } = s.issue(T);
  assert.equal(s.verify(T, "000000").ok, false);
  assert.equal(s.verify(T, "000000").ok, false);
  const third = s.verify(T, "000000");
  assert.equal(third.ok, false);
  // even the right code now fails — transfer is locked
  assert.equal(s.verify(T, codeForTestOnly).ok, false);
});

// --- cooling-off ---
test("a large new-payee transfer is held during the 48h cool-off", () => {
  const now = 1e9, sim = { lastChangeAt: now };
  const g = coolOffGuard(now + 3600_000, sim, { payeeId: "p", addedAt: now + 60_000 }, 50000000);
  assert.equal(g.allowed, false);
});
test("a small new-payee transfer within the cap is allowed during cool-off", () => {
  const now = 1e9, sim = { lastChangeAt: now };
  const g = coolOffGuard(now + 3600_000, sim, { payeeId: "p", addedAt: now + 60_000 }, 30_00000); // 30,000
  assert.equal(g.allowed, true);
});
test("an older payee keeps its normal limit during cool-off", () => {
  const now = 1e9, sim = { lastChangeAt: now };
  const g = coolOffGuard(now + 3600_000, sim, { payeeId: "old", addedAt: now - 30 * 86400_000 }, 50000000);
  assert.equal(g.allowed, true);
});
test("after the 48h cool-off passes, new payees are normal again", () => {
  const now = 1e9, sim = { lastChangeAt: now };
  const g = coolOffGuard(now + 49 * 3600_000, sim, { payeeId: "p", addedAt: now + 60_000 }, 50000000);
  assert.equal(g.allowed, true);
});
test("no recent SIM change means no cool-off", () => {
  assert.equal(coolOffGuard(1e9, { lastChangeAt: null }, { payeeId: "p", addedAt: 1e9 }, 50000000).allowed, true);
});

// --- relay attack ---
test("the relay defeats the old unbound OTP but not the bound one", () => {
  const r = runRelay();
  assert.equal(r.weakRelayed, true);    // old OTP: relayed successfully
  assert.equal(r.strongRelayed, false); // new OTP: code can't be reused for another payee
  assert.match(r.customerSawPayee, /6666/); // the message names the attacker's payee
});
