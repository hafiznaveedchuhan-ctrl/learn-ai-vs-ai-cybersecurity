// A model gateway: every model call passes through one place, so it can be logged, cost-counted, rate-limited
// and access-controlled per tool. Plus the AI audit trail (design call 2): metadata always, data in/out as its
// KIND + redacted preview + a salted hash (never the raw value), so you can prove "this was account X" by
// re-hashing, without storing X. PII is redacted. Cost and rate limits stop a runaway loop.
import { createHmac } from "node:crypto";
import { redact } from "./redact.ts";

export interface Budget { dailyLimitMinor: number; maxCallsPerMin: number }
export interface DataRef { kind: string; preview: string; hash: string } // what went in/out, safely
export interface AuditRow {
  at: number; company: string; user: string; tool: string; decision: string;
  tokens: number; costMinor: number; dataIn?: DataRef; dataOut?: DataRef;
}

// Record a piece of data safely: its kind, a redacted preview, and a salted hash of the raw value.
export function dataRef(secret: string, kind: string, raw: string): DataRef {
  return { kind, preview: redact(raw).slice(0, 80), hash: createHmac("sha256", secret).update(raw).digest("hex").slice(0, 16) };
}
// Prove a stored row refers to a given value, without the row ever holding it.
export function refMatches(secret: string, ref: DataRef, raw: string): boolean {
  return ref.hash === createHmac("sha256", secret).update(raw).digest("hex").slice(0, 16);
}

export class ModelGateway {
  private audit: AuditRow[] = [];
  private callTimes: number[] = [];
  private spentMinor = 0;
  private secret: string;
  private budget: Budget;
  private allowedModelHost: string;
  constructor(secret: string, budget: Budget, allowedModelHost: string) {
    this.secret = secret; this.budget = budget; this.allowedModelHost = allowedModelHost;
  }

  // Every call goes through here. Returns ok or the limit that stopped it; always writes an audit row.
  call(p: { company: string; user: string; tool: string; modelHost: string; tokens: number; costMinor: number; rawIn?: string; rawOut?: string; allowedTools: string[] }, now = Date.now()):
    { ok: true } | { ok: false; error: string } {
    const row: AuditRow = {
      at: now, company: p.company, user: p.user, tool: p.tool, decision: "pending",
      tokens: p.tokens, costMinor: p.costMinor,
      dataIn: p.rawIn !== undefined ? dataRef(this.secret, "input", p.rawIn) : undefined,
      dataOut: p.rawOut !== undefined ? dataRef(this.secret, "output", p.rawOut) : undefined,
    };
    const deny = (error: string) => { row.decision = `denied: ${error}`; this.audit.push(row); return { ok: false as const, error }; };
    if (p.modelHost !== this.allowedModelHost) return deny(`model host not allowed: ${p.modelHost}`);
    if (!p.allowedTools.includes(p.tool)) return deny(`tool not permitted: ${p.tool}`);
    this.callTimes = this.callTimes.filter((t) => now - t < 60_000);
    if (this.callTimes.length >= this.budget.maxCallsPerMin) return deny("rate limit");
    if (this.spentMinor + p.costMinor > this.budget.dailyLimitMinor) return deny("daily budget exhausted");
    this.callTimes.push(now); this.spentMinor += p.costMinor;
    row.decision = "ok"; this.audit.push(row);
    return { ok: true };
  }

  rows(): readonly AuditRow[] { return this.audit; }
  totalSpentMinor(): number { return this.spentMinor; }
  // The auditor's question: what did the agent do, in order, for a session?
  replay(user: string): string[] {
    return this.audit.filter((r) => r.user === user).map((r) =>
      `${new Date(r.at).toISOString()} ${r.tool} ${r.decision} cost=${r.costMinor} in=${r.dataIn?.kind ?? "-"} out=${r.dataOut?.kind ?? "-"}`);
  }
}
