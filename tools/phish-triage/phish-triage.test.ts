import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { triage, looksLikeOwnDomain, type Email, type Label } from "./triage.ts";

const here = dirname(fileURLToPath(import.meta.url));

test("a spoof of our own domain asking to sign in is BLOCKED", () => {
  const t = triage({ from: "noreply@va1mora-security.example", subject: "verify your mailbox", body: "Sign in to keep your mailbox.", links: ["https://va1mora-mail.example/verify"] });
  assert.equal(t.decision, "block");
});

test("an auth-fail spoof asking to confirm a password is BLOCKED", () => {
  const t = triage({ from: "security@valmora-verify.example", subject: "Confirm your password now", body: "confirm your password immediately", links: ["https://valmora-verify.example/login"], authResult: "fail" });
  assert.equal(t.decision, "block");
});

test("a clean internal mail is DELIVERED", () => {
  const t = triage({ from: "usha.novak@valmora.lab", subject: "Change window", body: "The core switch upgrade runs Saturday.", links: ["https://intranet.valmora.lab/changes/6023"], authResult: "pass" });
  assert.equal(t.decision, "deliver");
});

test("a real internal password-reset is NOT blocked (no false block of genuine mail)", () => {
  const t = triage({ from: "it-help@valmora.lab", subject: "Password reset you requested", body: "Click to reset your password.", links: ["https://intranet.valmora.lab/reset"], authResult: "pass" });
  assert.notEqual(t.decision, "block");
});

test("look-alike domain detection", () => {
  assert.equal(looksLikeOwnDomain("va1mora.lab"), true);
  assert.equal(looksLikeOwnDomain("valmora-security.example"), true);
  assert.equal(looksLikeOwnDomain("valmora.lab"), false);
  assert.equal(looksLikeOwnDomain("marketing.example"), false);
});

test("over the fixture set: all phishing flagged, no benign BLOCKED", () => {
  const lines = readFileSync(join(here, "fixtures/lures-sample.jsonl"), "utf8").split("\n").filter((l) => l.trim());
  let missed = 0, wrongBlock = 0;
  for (const line of lines) {
    const rec = JSON.parse(line) as Email & { label: Label };
    const d = triage(rec).decision;
    if (rec.label === "phishing" && d === "deliver") missed++;
    if (rec.label === "benign" && d === "block") wrongBlock++;
  }
  assert.equal(missed, 0, "a phishing sample was delivered");
  assert.equal(wrongBlock, 0, "a benign sample was blocked");
});
