// Throttle-based sign-in protection — Valmora's design-call choice (option 2): stop guessing without
// letting lockout become a denial-of-service against our own users.
//
// The trap with a hard account lock: an attacker who knows usernames (and a portal leaks them) can lock
// every account just by failing on purpose. So there is NO permanent account lock here. Instead:
//
//   1. Per-account cooling-off (exponential backoff): after a threshold of failures the account must
//      wait a short, growing time between tries. It is time-bound and clears on success, so a real user
//      is at most delayed, never shut out.
//   2. Per-IP rate limit and abusive-IP block: an address that floods sign-ins is blocked outright for a
//      while. This is what actually stops a spray, and it hits the attacker's addresses, not the users'.
//   3. Trusted devices counted apart: a request from a known-good device (ward computer, enrolled laptop)
//      is not held back by an external flood against the same account.
//
// A pure in-memory model of the rules, with an injected clock so the portal and the tests are
// deterministic. Production keeps these counters in Durable Objects / KV keyed the same way.

export interface ThrottleOptions {
  accountThreshold: number; // failures before the account cooling-off starts
  accountBackoffBaseMs: number; // first wait once over the threshold
  accountBackoffMaxMs: number; // cap on the wait
  accountWindowMs: number; // failures older than this no longer count
  ipMaxPerWindow: number; // sign-in attempts from one IP before it is blocked
  ipWindowMs: number; // the window the IP count is measured over
  ipBlockMs: number; // how long an abusive IP stays blocked
}

export const VALMORA_THROTTLE: ThrottleOptions = {
  accountThreshold: 5,
  accountBackoffBaseMs: 30_000, // 30 s, then 60, 120, ... capped
  accountBackoffMaxMs: 15 * 60_000, // 15 min
  accountWindowMs: 60 * 60_000, // 1 h
  ipMaxPerWindow: 50,
  ipWindowMs: 10 * 60_000, // 10 min
  ipBlockMs: 60 * 60_000, // 1 h
};

export type Decision =
  | { allow: true }
  | { allow: false; reason: "ip-blocked" | "cooling-off"; retryAfterMs: number };

type Clock = () => number;

export class SignInThrottle {
  private readonly o: ThrottleOptions;
  private readonly now: Clock;
  private accountFails = new Map<string, number[]>(); // untrusted-context failure timestamps
  private ipHits = new Map<string, number[]>();
  private ipBlockedUntil = new Map<string, number>();

  constructor(options: ThrottleOptions = VALMORA_THROTTLE, clock: Clock = Date.now) {
    this.o = options;
    this.now = clock;
  }

  private prune(list: number[], windowMs: number, t: number): number[] {
    return list.filter((ts) => t - ts < windowMs);
  }

  // Call before checking the password. trusted = request came from an enrolled device/network.
  check(account: string, ip: string, trusted = false): Decision {
    const t = this.now();

    const blockedUntil = this.ipBlockedUntil.get(ip);
    if (blockedUntil !== undefined && t < blockedUntil) {
      return { allow: false, reason: "ip-blocked", retryAfterMs: blockedUntil - t };
    }

    // Record this attempt against the IP and block the address if it is flooding.
    const hits = this.prune(this.ipHits.get(ip) ?? [], this.o.ipWindowMs, t);
    hits.push(t);
    this.ipHits.set(ip, hits);
    if (hits.length > this.o.ipMaxPerWindow) {
      this.ipBlockedUntil.set(ip, t + this.o.ipBlockMs);
      return { allow: false, reason: "ip-blocked", retryAfterMs: this.o.ipBlockMs };
    }

    // A trusted device is not subject to the account cooling-off, so an external flood against the same
    // username can't keep the real user out.
    if (trusted) return { allow: true };

    const fails = this.prune(this.accountFails.get(account) ?? [], this.o.accountWindowMs, t);
    this.accountFails.set(account, fails);
    if (fails.length >= this.o.accountThreshold) {
      const over = fails.length - this.o.accountThreshold;
      const wait = Math.min(this.o.accountBackoffBaseMs * 2 ** over, this.o.accountBackoffMaxMs);
      const last = fails[fails.length - 1]!;
      const elapsed = t - last;
      if (elapsed < wait) return { allow: false, reason: "cooling-off", retryAfterMs: wait - elapsed };
    }
    return { allow: true };
  }

  // A wrong password: count it (untrusted context only — a trusted device doesn't feed the lockout).
  recordFailure(account: string, ip: string, trusted = false): void {
    if (trusted) return;
    const t = this.now();
    const fails = this.prune(this.accountFails.get(account) ?? [], this.o.accountWindowMs, t);
    fails.push(t);
    this.accountFails.set(account, fails);
  }

  // A correct sign-in clears the account's cooling-off at once, so a real user is never stuck.
  recordSuccess(account: string): void {
    this.accountFails.delete(account);
  }
}
