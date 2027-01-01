// Why slow hashing matters. A password is stored as the output of a deliberately slow, salted,
// memory-hard function, so an attacker who steals the table still has to spend real time per guess.
//
// The portal's production choice is Argon2id (memory ~19 MiB, time cost 2, parallelism 1) — the OWASP
// Password Storage default. Argon2 needs a native module, so for a zero-dependency demo this file uses
// Node's built-in scrypt as the stand-in slow hash and a single SHA-256 as the "fast, wrong" hash, to
// show the gap concretely. The lesson is the same: a general-purpose fast hash (SHA-256, MD5) is wrong
// for passwords because a GPU does billions a second; a slow memory-hard hash makes each guess costly.
import { scryptSync, randomBytes, createHash, timingSafeEqual } from "node:crypto";

// Production hashing parameters the portal records, for Argon2id.
export const ARGON2ID_PARAMS = { algorithm: "argon2id", memoryKiB: 19456, timeCost: 2, parallelism: 1 } as const;

// scrypt work factor. N is the CPU/memory cost; higher is slower and more memory-hard.
const SCRYPT = { N: 1 << 15, r: 8, p: 1, keyLen: 32, maxmem: 64 * 1024 * 1024 } as const; // N = 32768, ~34 MiB

// The slow, correct way: salted scrypt. Returns "scrypt$<saltHex>$<hashHex>".
export function hashSlow(password: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, SCRYPT.keyLen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: SCRYPT.maxmem });
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export function verifySlow(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, salt, expected.length, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: SCRYPT.maxmem });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// The fast, WRONG way for passwords: a single unsalted SHA-256. Here only to measure the difference.
export function hashFastWrong(password: string): string {
  return createHash("sha256").update(password).digest("hex");
}
