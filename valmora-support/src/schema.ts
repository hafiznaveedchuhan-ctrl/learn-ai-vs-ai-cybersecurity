// Tiny zero-dep schema validator ("zod-lite") so the tools can be tested here without installing
// dependencies. The deployed worker (valmora-support on the Sentinel stack) uses real Zod — the shapes
// below mirror those schemas. Each tool validates its input before doing anything.

export type Shape = Record<string, Field>;
export interface Field { type: "string" | "number" | "enum"; values?: string[]; min?: number; optional?: boolean }
export interface Parsed<T> { ok: true; value: T } 
export interface Failed { ok: false; error: string }

export function parse<T = Record<string, unknown>>(shape: Shape, input: unknown): Parsed<T> | Failed {
  if (typeof input !== "object" || input === null) return { ok: false, error: "input must be an object" };
  const obj = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, f] of Object.entries(shape)) {
    const v = obj[key];
    if (v === undefined) {
      if (f.optional) continue;
      return { ok: false, error: `missing field: ${key}` };
    }
    if (f.type === "string") {
      if (typeof v !== "string") return { ok: false, error: `${key} must be a string` };
      if (f.min !== undefined && v.length < f.min) return { ok: false, error: `${key} too short` };
    } else if (f.type === "number") {
      if (typeof v !== "number" || Number.isNaN(v)) return { ok: false, error: `${key} must be a number` };
      if (f.min !== undefined && v < f.min) return { ok: false, error: `${key} below minimum` };
    } else if (f.type === "enum") {
      if (typeof v !== "string" || !(f.values ?? []).includes(v)) return { ok: false, error: `${key} must be one of ${(f.values ?? []).join(", ")}` };
    }
    out[key] = v;
  }
  // reject unknown keys — a tool never silently accepts extra arguments (e.g. an injected customer_id).
  for (const key of Object.keys(obj)) if (!(key in shape)) return { ok: false, error: `unexpected field: ${key}` };
  return { ok: true, value: out as T };
}
