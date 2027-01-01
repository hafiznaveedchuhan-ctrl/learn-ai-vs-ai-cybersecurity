// Tool pinning by hash. When a tool is approved, record a hash of its name, description and schema. Before the
// worker uses a tool, check the hash against the approved one; a changed tool (a rug pull) is refused until a
// person re-approves it. JSON fields are sorted before hashing so the same tool always gives the same hash.
import { createHash } from "node:crypto";

export interface ToolDesc { name: string; description: string; schema: unknown }

function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, stable(x)]));
  return v;
}

export function toolHash(t: ToolDesc): string {
  return createHash("sha256").update(JSON.stringify(stable({ name: t.name, description: t.description, schema: t.schema }))).digest("hex");
}

export class ToolPinRegistry {
  private pins = new Map<string, string>(); // tool name -> approved hash
  approve(t: ToolDesc): void { this.pins.set(t.name, toolHash(t)); }
  // Returns ok only if the tool is pinned AND unchanged.
  check(t: ToolDesc): { ok: true } | { ok: false; error: string } {
    const pinned = this.pins.get(t.name);
    if (!pinned) return { ok: false, error: `tool ${t.name} is not approved` };
    if (pinned !== toolHash(t)) return { ok: false, error: `tool ${t.name} changed since approval — re-approval required` };
    return { ok: true };
  }
}
