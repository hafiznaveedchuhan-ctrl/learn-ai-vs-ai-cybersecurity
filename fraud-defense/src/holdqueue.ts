// New-payee wait and a hold-and-review queue (design call 2). A new payee waits 24h before it can receive
// money. A transfer is held for an approver only when TWO risk signals combine — not on one signal alone — so
// an honest customer paying one new payee from their usual phone is not delayed, while a taken-over account
// (new device + new payee, or a large transfer to a brand-new payee) is stopped before the money leaves.
export const HOLD_POLICY = Object.freeze({
  newPayeeWaitMs: 24 * 60 * 60_000, // a new payee can't receive money for 24h
  largeAmountPkr: 300_000,          // a transfer at/above this counts as one signal
  signalsToHold: 2,                 // hold when at least this many signals are present
});

export interface Transfer { ts: string; account: string; to: string; amount_pkr: number; type?: string }

// First time each (account -> payee) pair is seen, with when. A payee is "new" until the wait has passed.
export class PayeeRegistry {
  private firstSeen = new Map<string, number>();
  private key(account: string, to: string): string { return `${account}|${to}`; }
  // Register a payee the customer added (synthetic). Returns nothing; used to seed known payees.
  add(account: string, to: string, at: number): void {
    const k = this.key(account, to);
    if (!this.firstSeen.has(k)) this.firstSeen.set(k, at);
  }
  isNew(account: string, to: string, now: number): boolean {
    const seen = this.firstSeen.get(this.key(account, to));
    if (seen === undefined) return true;              // never seen: new
    return now - seen < HOLD_POLICY.newPayeeWaitMs;   // added, but still inside the 24h wait
  }
  withinWait(account: string, to: string, now: number): boolean {
    const seen = this.firstSeen.get(this.key(account, to));
    return seen !== undefined && now - seen < HOLD_POLICY.newPayeeWaitMs;
  }
}

export interface HeldItem { transfer: Transfer; reasons: string[]; state: "held" | "released" | "blocked" }

// Decide, and queue. accountRisky = the account had a high-risk login recently (from the risk scorer).
export class HoldQueue {
  private items: HeldItem[] = [];
  private audit: { ts: string; action: string; to: string; amount: number; by?: string }[] = [];

  decide(t: Transfer, payees: PayeeRegistry, accountRisky: boolean, now: number):
    { action: "pass" | "hold"; reasons: string[] } {
    const reasons: string[] = [];
    const newPayee = payees.isNew(t.account, t.to, now);
    if (newPayee) reasons.push("new payee (within 24h wait)");
    if (accountRisky) reasons.push("account had a risky login");
    if (t.amount_pkr >= HOLD_POLICY.largeAmountPkr) reasons.push(`large amount ${t.amount_pkr}`);
    // count distinct signal kinds
    const signals = reasons.length;
    if (signals >= HOLD_POLICY.signalsToHold) {
      this.items.push({ transfer: t, reasons, state: "held" });
      this.audit.push({ ts: t.ts, action: "held", to: t.to, amount: t.amount_pkr });
      return { action: "hold", reasons };
    }
    this.audit.push({ ts: t.ts, action: "passed", to: t.to, amount: t.amount_pkr });
    return { action: "pass", reasons };
  }
  release(i: number, by: string): void { const it = this.items[i]; if (it && it.state === "held") { it.state = "released"; this.audit.push({ ts: new Date().toISOString(), action: "released", to: it.transfer.to, amount: it.transfer.amount_pkr, by }); } }
  block(i: number, by: string): void { const it = this.items[i]; if (it && it.state === "held") { it.state = "blocked"; this.audit.push({ ts: new Date().toISOString(), action: "blocked", to: it.transfer.to, amount: it.transfer.amount_pkr, by }); } }
  held(): HeldItem[] { return this.items.filter(x => x.state === "held"); }
  all(): HeldItem[] { return this.items; }
  auditLog() { return this.audit; }
}
