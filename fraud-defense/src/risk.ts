// Risk signals for synthetic logins. No per-login check catches a takeover from thousands of addresses, because
// each address tries once and each login looks normal on its own. These signals look across accounts, devices
// and time, so the pattern shows: many failures on one account, a success from a brand-new device, an OTP that
// was relayed, and two sign-ins too far apart to be the same person.
export interface Login {
  ts: string; account: string; device_id: string; ip: string;
  city: string; country?: string; result: string; mfa?: string; type?: string;
}
export interface Score { score: number; reasons: string[] }

// Synthetic city coordinates (degrees) for the impossible-travel check. "unknown" has none, which is itself a sign.
const CITY: Record<string, [number, number]> = {
  Lahore: [31.5, 74.3], Islamabad: [33.7, 73.0], Karachi: [24.9, 67.0], Dubai: [25.2, 55.3],
};
function km(a: [number, number], b: [number, number]): number {
  const R = 6371, d2r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * d2r, dLon = (b[1] - a[1]) * d2r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * d2r) * Math.cos(b[0] * d2r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// A baseline of what is normal for each account: the devices and cities it has signed in from before.
export class History {
  private devices = new Map<string, Set<string>>();
  private lastSeen = new Map<string, { ts: number; city: string }>();
  learn(l: Login): void {
    if (l.result !== "success") return;
    if (!this.devices.has(l.account)) this.devices.set(l.account, new Set());
    this.devices.get(l.account)!.add(l.device_id);
    this.lastSeen.set(l.account, { ts: Date.parse(l.ts), city: l.city });
  }
  knownDevice(account: string, device: string): boolean {
    return this.devices.get(account)?.has(device) ?? false;
  }
  lastFor(account: string) { return this.lastSeen.get(account); }
}

// Rolling counters over a time window, per account and per device.
export class Velocity {
  private byAccount = new Map<string, number[]>();
  private byDevice = new Map<string, number[]>();
  private windowMs: number;
  constructor(windowMinutes = 10) { this.windowMs = windowMinutes * 60_000; }
  private bump(m: Map<string, number[]>, key: string, t: number): number {
    const arr = (m.get(key) ?? []).filter(x => t - x <= this.windowMs);
    arr.push(t); m.set(key, arr); return arr.length;
  }
  record(l: Login): { account: number; device: number } {
    const t = Date.parse(l.ts);
    return { account: this.bump(this.byAccount, l.account, t), device: this.bump(this.byDevice, l.device_id, t) };
  }
}

// Track recent failures per account, so a success right after a burst of failures scores higher.
export class FailTracker {
  private fails = new Map<string, number>();
  note(l: Login): void {
    if (l.result === "wrong_password" || l.result === "mfa_failed") this.fails.set(l.account, (this.fails.get(l.account) ?? 0) + 1);
  }
  recentFails(account: string): number { return this.fails.get(account) ?? 0; }
}

export interface Thresholds { accountVelocity: number; deviceVelocity: number; impossibleKmph: number }
export const DEFAULT_THRESHOLDS: Thresholds = { accountVelocity: 5, deviceVelocity: 10, impossibleKmph: 900 };

// Score one login. Higher score = riskier; reasons say why.
export function scoreLogin(
  l: Login, hist: History, vel: Velocity, fails: FailTracker, th: Thresholds = DEFAULT_THRESHOLDS,
): Score {
  const reasons: string[] = []; let score = 0;
  const v = vel.record(l);
  if (v.account >= th.accountVelocity) { score += 2; reasons.push(`account velocity ${v.account} in window`); }
  if (v.device >= th.deviceVelocity) { score += 2; reasons.push(`device velocity ${v.device} in window`); }
  if (l.result === "success") {
    if (!hist.knownDevice(l.account, l.device_id)) { score += 2; reasons.push("new device"); }
    if (fails.recentFails(l.account) >= 3) { score += 2; reasons.push("success after repeated failures"); }
    if (l.mfa === "otp_relayed") { score += 3; reasons.push("OTP relayed"); }
    const last = hist.lastFor(l.account);
    if (last && CITY[l.city] && CITY[last.city]) {
      const hours = (Date.parse(l.ts) - last.ts) / 3_600_000;
      if (hours > 0) { const kmph = km(CITY[last.city], CITY[l.city]) / hours;
        if (kmph > th.impossibleKmph) { score += 2; reasons.push(`impossible travel ${Math.round(kmph)} km/h`); } }
    } else if (l.city === "unknown") { score += 1; reasons.push("location unknown"); }
  }
  fails.note(l);
  return { score, reasons };
}
