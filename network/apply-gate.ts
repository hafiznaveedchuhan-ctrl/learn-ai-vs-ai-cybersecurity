// The fingerprint of network/generated/: checks/run.ts records it on a pass, and apply.ts applies only that content.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const GEN = new URL("./generated/", import.meta.url);
export function hashGenerated(): string {
  const h = createHash("sha256");
  for (const d of ["frr", "ios", "nft", "dnsmasq"]) {
    const dir = new URL(`${d}/`, GEN); if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).sort()) h.update(`${d}/${f}\n`).update(readFileSync(new URL(f, dir)));
  }
  return h.digest("hex");
}

