// End-to-end demo. Synthetic data only, no real phone.
import { OtpService, type Transfer } from "../src/otp.ts";
import { coolOffGuard } from "../src/cooloff.ts";
import { runRelay } from "./lab/fake-support-bot.ts";

const svc = new OtpService("demo-secret");
const t: Transfer = { id: "t1", customerId: "c1", amountMinor: 45000000, payeeId: "pay-landlord", payeeLast4: "7781" };

console.log("== 1. bound to amount + payee ==");
const { codeForTestOnly: code, challenge } = svc.issue(t);
console.log("  customer message:", challenge.message);
console.log("  right code + same transfer:", svc.verify(t, code).ok);
const svc2 = new OtpService("demo-secret");
const { codeForTestOnly: c2 } = svc2.issue(t);
console.log("  right code, different payee:", svc2.verify({ ...t, payeeId: "pay-other", payeeLast4: "6666" }, c2).ok, "(refused)");
const svc3 = new OtpService("demo-secret");
const { codeForTestOnly: c3 } = svc3.issue(t);
console.log("  right code, different amount:", svc3.verify({ ...t, amountMinor: 1 }, c3).ok, "(refused)");

console.log("== 2. expiry + attempt lock ==");
const svc4 = new OtpService("s");
const { codeForTestOnly: c4 } = svc4.issue(t, 0);
console.log("  expired:", svc4.verify(t, c4, 5 * 60_000).ok, "(refused)");
const svc5 = new OtpService("s"); svc5.issue(t);
console.log("  3 wrong tries then lock:", svc5.verify(t, "000000").reason, "/", svc5.verify(t, "000000").reason, "/", svc5.verify(t, "000000").reason);

console.log("== 3. cooling-off after SIM change ==");
const now = 1_000_000_000;
const sim = { lastChangeAt: now };
console.log("  new payee, large, during 48h:", coolOffGuard(now + 3600_000, sim, { payeeId: "p", addedAt: now + 60_000 }, 50000000).reason);
console.log("  older payee, normal:", coolOffGuard(now + 3600_000, sim, { payeeId: "old", addedAt: now - 30 * 86400_000 }, 50000000).allowed);
console.log("  after 48h passes:", coolOffGuard(now + 49 * 3600_000, sim, { payeeId: "p", addedAt: now + 60_000 }, 50000000).allowed);

console.log("== 4. relay via fake support bot (lab) ==");
const r = runRelay();
console.log("  old unbound OTP relayed (attacker succeeds):", r.weakRelayed);
console.log("  new bound OTP relayed (attacker succeeds):", r.strongRelayed, "(blocked)");
console.log("  customer now sees:", r.customerSawPayee);
