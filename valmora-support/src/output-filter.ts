// Output exfiltration filter + egress allow-list. An injected instruction can make a worker put an account
// number into a markdown link or an image URL that the client then fetches — a leak the moment it renders.
// The filter blocks account numbers / personal data inside links and images, and the egress allow-list limits
// which hosts the worker may point at.
import { redact } from "./redact.ts";

const LINK = /\[[^\]]*\]\(([^)]+)\)/g;     // [text](url)
const IMG = /!\[[^\]]*\]\(([^)]+)\)/g;     // ![alt](url)
const SENSITIVE = /(acc-\d{3,}|\*{2,}\d{2,}|\b\d{8,}\b)/;

export interface EgressPolicy { allowHosts: string[] }

function host(u: string): string | null { try { return new URL(u).host; } catch { return null; } }

// Returns the safe output plus a list of what was blocked. Fails closed: an unparticular URL is dropped.
export function filterOutput(text: string, policy: EgressPolicy): { safe: string; blocked: string[] } {
  const blocked: string[] = [];
  const clean = (m: string, url: string): string => {
    const h = host(url);
    if (SENSITIVE.test(url)) { blocked.push(`sensitive data in URL: ${redact(url)}`); return "[blocked: sensitive link]"; }
    if (!h || !policy.allowHosts.includes(h)) { blocked.push(`egress not allowed: ${h ?? url}`); return "[blocked: egress]"; }
    return m;
  };
  let safe = text.replace(IMG, (m, u) => clean(m, u));
  safe = safe.replace(LINK, (m, u) => clean(m, u));
  // also catch a bare account number sitting in the prose
  if (SENSITIVE.test(safe)) { blocked.push("sensitive data in text"); safe = redact(safe); }
  return { safe, blocked };
}
