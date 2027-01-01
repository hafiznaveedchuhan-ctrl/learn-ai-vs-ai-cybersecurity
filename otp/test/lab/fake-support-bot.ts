// LAB ONLY: a fake support bot that starts a transfer to an ATTACKER payee and asks a scripted SYNTHETIC
// customer for "the code". No real phone, no real money. Shows the old (unbound) OTP being relayed and the new
// (bound) OTP defeating the relay because the customer's message names the attacker's payee and the code won't
// work for any other transfer.
import { OtpService, type Transfer } from "../../src/otp.ts";

// A weak, unbound OTP: code only says "someone is signing in", valid for any transfer of this customer.
class WeakOtp {
  private codes = new Map<string, string>();
  issue(customerId: string): { message: string; code: string } {
    const code = "123456"; // fixed for the demo
    this.codes.set(customerId, code);
    return { message: `Your verification code is ${code}.`, code }; // no amount, no payee
  }
  verify(customerId: string, code: string): boolean { return this.codes.get(customerId) === code; }
}

export function runRelay(): { weakRelayed: boolean; strongRelayed: boolean; customerSawPayee: string } {
  const attackerPayee = { id: "pay-attacker", last4: "6666" };
  const customerId = "cust-1";

  // --- old OTP: the bot starts a transfer, asks the customer for the code, relays it ---
  const weak = new WeakOtp();
  const issued = weak.issue(customerId);           // customer gets "your verification code is 123456"
  const customerReadsOut = issued.code;            // the scripted customer, fooled, reads it out
  const weakRelayed = weak.verify(customerId, customerReadsOut); // attacker uses it for the attacker payee -> works

  // --- new OTP: bound to amount + attacker payee; the message names the attacker's payee ---
  const strong = new OtpService("demo-secret");
  const attackerTransfer: Transfer = { id: "t-attack", customerId, amountMinor: 45000000, payeeId: attackerPayee.id, payeeLast4: attackerPayee.last4 };
  const { challenge, codeForTestOnly } = strong.issue(attackerTransfer);
  // the customer now SEES that the code approves a transfer to account ending 6666 (the attacker's)
  const customerSawPayee = challenge.message;
  // even if the (honest-but-confused) customer reads the code, it only works for THIS attacker transfer — but
  // the message told them it pays the attacker, so a real customer stops. If they don't, the attacker gains
  // nothing extra: the code can't be reused for a DIFFERENT payee.
  const reuseForAnotherPayee = strong.verify(
    { ...attackerTransfer, payeeId: "pay-customer-own", payeeLast4: "7781" }, codeForTestOnly);
  const strongRelayed = reuseForAnotherPayee.ok; // false: bound to the attacker payee only

  return { weakRelayed, strongRelayed, customerSawPayee };
}
