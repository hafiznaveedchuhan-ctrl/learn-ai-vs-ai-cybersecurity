// Model file integrity: record a checksum (or signature) of each model file the worker loads, and refuse a file
// whose checksum doesn't match. A tampered or swapped model file fails the check and is not loaded.
import { createHash } from "node:crypto";

export function sha256(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export class ModelManifest {
  private expected = new Map<string, string>(); // file name -> expected sha256
  pin(name: string, bytes: Uint8Array | string): void { this.expected.set(name, sha256(bytes)); }
  verify(name: string, bytes: Uint8Array | string): { ok: true } | { ok: false; error: string } {
    const want = this.expected.get(name);
    if (!want) return { ok: false, error: `model file ${name} is not in the manifest` };
    if (want !== sha256(bytes)) return { ok: false, error: `model file ${name} failed checksum — tampered or swapped` };
    return { ok: true };
  }
}
