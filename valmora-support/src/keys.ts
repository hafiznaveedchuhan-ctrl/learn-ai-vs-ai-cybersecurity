// Scoped keys + per-tool access control. A leaked broad key is a disaster; a key scoped to one job with a
// spend limit can do only that job and is easy to catch. Keys live only in Worker secrets (never in code).
export interface ScopedKey { id: string; allowedTools: string[]; spendLimitMinor: number; spentMinor: number }

export class KeyRegistry {
  private keys = new Map<string, ScopedKey>();
  issue(id: string, allowedTools: string[], spendLimitMinor: number): ScopedKey {
    const k: ScopedKey = { id, allowedTools, spendLimitMinor, spentMinor: 0 };
    this.keys.set(id, k);
    return k;
  }
  rotate(oldId: string, newId: string): ScopedKey | null {
    const k = this.keys.get(oldId);
    if (!k) return null;
    this.keys.delete(oldId); // old key is dead immediately
    const n = { ...k, id: newId, spentMinor: 0 };
    this.keys.set(newId, n);
    return n;
  }
  // May this key call this tool, and is there budget? Fail closed.
  authorize(id: string, tool: string, costMinor: number): { ok: true } | { ok: false; error: string } {
    const k = this.keys.get(id);
    if (!k) return { ok: false, error: `unknown or revoked key ${id}` };
    if (!k.allowedTools.includes(tool)) return { ok: false, error: `key ${id} not scoped for tool ${tool}` };
    if (k.spentMinor + costMinor > k.spendLimitMinor) return { ok: false, error: `key ${id} over spend limit` };
    k.spentMinor += costMinor;
    return { ok: true };
  }
}
