// Layer 2b: elicitation. A payee change (design call 2) needs the customer to confirm the exact payee name and
// account through the client before it can proceed — and an approver after. The confirmation is a requestState
// sealed with HMAC and bound to the customer, the tool and the exact arguments, so a confirmation cannot be
// replayed by another user or reused for different arguments. A plain two-call fallback (propose -> confirm by
// id) is provided for clients without elicitation.
import { createHmac, timingSafeEqual } from "node:crypto";

export interface Binding { customerId: string; tool: string; args: Record<string, unknown> }

function canon(b: Binding): string {
  // stable serialisation of the binding so the same values always hash the same
  return JSON.stringify({ c: b.customerId, t: b.tool, a: sortObj(b.args) });
}
function sortObj(o: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
}

// Create the sealed requestState the client shows the customer to confirm.
export function createRequestState(secret: string, b: Binding, nowMs = Date.now(), ttlMs = 600_000): string {
  const payload = `${canon(b)}|exp:${nowMs + ttlMs}`;
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${Buffer.from(payload).toString("base64url")}.${sig}`;
}

// Verify a returned requestState against the binding the server is about to act on.
export function verifyRequestState(secret: string, token: string, b: Binding, nowMs = Date.now()): { ok: true } | { ok: false; error: string } {
  const [body, sig] = token.split(".");
  if (!body || !sig) return { ok: false, error: "malformed requestState" };
  const payload = Buffer.from(body, "base64url").toString("utf8");
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(sig), e = Buffer.from(expected);
  if (a.length !== e.length || !timingSafeEqual(a, e)) return { ok: false, error: "bad signature" };
  const m = /\|exp:(\d+)$/.exec(payload);
  if (!m) return { ok: false, error: "no expiry" };
  if (nowMs > Number(m[1])) return { ok: false, error: "expired" };
  // the signed payload must match the binding the server is acting on (customer + tool + args)
  const wantPrefix = canon(b) + "|exp:";
  if (!payload.startsWith(wantPrefix)) return { ok: false, error: "binding mismatch (customer, tool or args differ)" };
  return { ok: true };
}
