// Break-glass access (design call 2): emergency access that works fast but is never silent. Only senior roles may
// use it; it needs a written reason; it expires after 30 minutes; it raises an alert at once; and it ALWAYS
// creates a review task for a DIFFERENT person — never the user who opened it. If that user is the only reviewer
// available, the review is queued for the next independent reviewer rather than self-reviewed, so the control is
// never defeated by one person.
import { hasRole, CAN_BREAK_GLASS } from "./roles.ts";
import type { Staff } from "./roles.ts";
import type { AuditLog } from "./audit.ts";

export const BREAK_GLASS_POLICY = Object.freeze({ ttlMs: 30 * 60_000 });

export interface Session {
  id: string; user: string; reason: string; openedAt: number; expiresAt: number;
  reviewer: string | null; reviewState: "pending" | "queued" | "reviewed";
}
export interface ReviewTask { sessionId: string; assignedTo: string | null; state: "pending" | "queued" | "reviewed" }

export class BreakGlass {
  private sessions = new Map<string, Session>();
  private reviews: ReviewTask[] = [];
  private audit: AuditLog;
  constructor(audit: AuditLog) { this.audit = audit; }

  // Open a break-glass session. independentReviewers = senior people other than the user who can review.
  open(id: string, user: Staff, reason: string, now: number, independentReviewers: Staff[]):
    { ok: boolean; reason?: string; session?: Session } {
    const nowIso = new Date(now).toISOString();
    if (!hasRole(user, CAN_BREAK_GLASS)) {
      this.audit.add({ ts: nowIso, action: "break_glass:open", actor: user.id, outcome: "refused", reason: "role may not use break-glass" });
      return { ok: false, reason: "role may not use break-glass" };
    }
    if (!reason || reason.trim().length < 3) {
      this.audit.add({ ts: nowIso, action: "break_glass:open", actor: user.id, outcome: "refused", reason: "no written reason" });
      return { ok: false, reason: "a written reason is required" };
    }
    // pick a reviewer who is NOT the user; if none now, queue for the next independent reviewer (never self)
    const reviewer = independentReviewers.find(r => r.id !== user.id) ?? null;
    const s: Session = {
      id, user: user.id, reason: reason.trim(), openedAt: now, expiresAt: now + BREAK_GLASS_POLICY.ttlMs,
      reviewer: reviewer ? reviewer.id : null, reviewState: reviewer ? "pending" : "queued",
    };
    this.sessions.set(id, s);
    this.reviews.push({ sessionId: id, assignedTo: s.reviewer, state: s.reviewState });
    // alert at once
    this.audit.add({ ts: nowIso, action: "break_glass:open", actor: user.id, detail: `reason: ${s.reason}; review: ${s.reviewState}${reviewer ? " -> " + reviewer.id : ""}`, outcome: "done" });
    return { ok: true, session: s };
  }

  active(id: string, now: number): boolean {
    const s = this.sessions.get(id);
    return !!s && now < s.expiresAt;
  }

  // An independent reviewer (never the user) records the review.
  review(sessionId: string, by: Staff, now: number): { ok: boolean; reason?: string } {
    const s = this.sessions.get(sessionId);
    if (!s) return { ok: false, reason: "no such session" };
    if (by.id === s.user) {
      this.audit.add({ ts: new Date(now).toISOString(), action: "break_glass:review", actor: by.id, target: sessionId, outcome: "refused", reason: "cannot review own break-glass" });
      return { ok: false, reason: "cannot review your own break-glass use" };
    }
    if (!hasRole(by, CAN_BREAK_GLASS)) return { ok: false, reason: "reviewer must be a senior role" };
    s.reviewState = "reviewed"; s.reviewer = by.id;
    const rt = this.reviews.find(r => r.sessionId === sessionId); if (rt) { rt.state = "reviewed"; rt.assignedTo = by.id; }
    this.audit.add({ ts: new Date(now).toISOString(), action: "break_glass:review", actor: by.id, target: sessionId, outcome: "done" });
    return { ok: true };
  }
  pendingReviews(): ReviewTask[] { return this.reviews.filter(r => r.state !== "reviewed"); }
  getSession(id: string): Session | undefined { return this.sessions.get(id); }
}
