// An OTP service for synthetic Valmora transfers. A code is bound to the exact transfer (amount + payee), only
// its hash is stored, and the message shows the amount and the payee's last four so the customer can read what
// the code approves. This turns the code into a confirmation a relay can't reuse: an attacker who starts a
// transfer to their own payee and asks the customer for "the code" gets a message naming the attacker's payee,
// and the code won't work for any other transfer.
import { randomInt, createHmac, timingSafeEqual } from "node:crypto";
import { OTP_POLICY } from "./config.ts";

export interface Transfer { id: string; customerId: string; amountMinor: number; payeeId: string; payeeLast4: string }
export interface Challenge {
  transferId: string; customerId: string; amountMinor: number; payeeId: string;
  codeHash: string; expiresAt: number; attempts: number; locked: boolean; consumed: boolean; message: string;
}

function hashCode(secret: string, t: Transfer, code: string): string {
  // bind the code's hash to the exact transfer: amount + payee, not just the digits
  return createHmac("sha256", secret).update(`${t.id}|${t.customerId}|${t.amountMinor}|${t.payeeId}|${code}`).digest("hex");
}

export class OtpService {
  private challenges = new Map<string, Challenge>();
  private secret: string;
  constructor(secret: string) { this.secret = secret; }

  // Issue a code for one transfer. Returns the challenge (message shown to the customer) and, for the test
  // harness only, the code itself — in production the code is sent by SMS and never returned to the caller.
  issue(t: Transfer, now = Date.now()): { challenge: Challenge; codeForTestOnly: string } {
    const code = String(randomInt(0, 10 ** OTP_POLICY.codeLength)).padStart(OTP_POLICY.codeLength, "0");
    const message = `Your code to send ${(t.amountMinor / 100).toFixed(2)} to account ending ${t.payeeLast4} is ${code}. Never share this code. If you did not start this, call us.`;
    const challenge: Challenge = {
      transferId: t.id, customerId: t.customerId, amountMinor: t.amountMinor, payeeId: t.payeeId,
      codeHash: hashCode(this.secret, t, code), expiresAt: now + OTP_POLICY.expiryMs,
      attempts: 0, locked: false, consumed: false, message,
    };
    this.challenges.set(t.id, challenge);
    // the message the customer sees hides the code (in production the code is only in the SMS)
    return { challenge: { ...challenge, message: message.replace(code, "••••••") }, codeForTestOnly: code };
  }

  // Verify a code for a transfer. The transfer passed in must match the one the code was issued for, exactly.
  verify(t: Transfer, code: string, now = Date.now()): { ok: true } | { ok: false; reason: string } {
    const c = this.challenges.get(t.id);
    if (!c) return { ok: false, reason: "no challenge for this transfer" };
    if (c.consumed) return { ok: false, reason: "code already used" };
    if (c.locked) return { ok: false, reason: "locked after too many attempts" };
    if (now > c.expiresAt) return { ok: false, reason: "code expired" };
    // transaction binding: the amount and payee must match what the code was issued for
    if (t.amountMinor !== c.amountMinor || t.payeeId !== c.payeeId || t.customerId !== c.customerId)
      return { ok: false, reason: "code not valid for this amount/payee (relay or reuse)" };
    const want = Buffer.from(c.codeHash), got = Buffer.from(hashCode(this.secret, t, code));
    const match = want.length === got.length && timingSafeEqual(want, got);
    if (!match) {
      c.attempts++;
      if (c.attempts >= OTP_POLICY.maxAttempts) c.locked = true;
      return { ok: false, reason: c.locked ? "locked after too many attempts" : "wrong code" };
    }
    c.consumed = true; // single use
    return { ok: true };
  }
}
