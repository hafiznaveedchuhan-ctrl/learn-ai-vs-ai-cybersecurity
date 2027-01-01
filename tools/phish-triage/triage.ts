// Phishing triage for Valmora (step 21). Scores a reported email and returns a tiered decision — the
// design call (option 3): only a near-certain, own-domain impersonation is auto-blocked; the genuine
// "maybe" goes to a human fast; low risk is delivered with a warning. Wrongly blocking a real customer
// email is very costly for a bank, so the bar to BLOCK is high.
//
// Pure functions, zero deps, node --experimental-strip-types. Production would also read the real SPF/DKIM/
// DMARC result; here `authFail` carries that signal (an own-domain lookalike is treated as a spoof).

export type Decision = "block" | "human-review" | "warn" | "deliver";
export type Label = "phishing" | "benign";

export interface Email {
  id?: string;
  from: string;
  to?: string;
  subject: string;
  body: string;
  links?: string[];
  authResult?: "pass" | "fail" | "none"; // SPF/DKIM/DMARC outcome, when known
}

export interface Triage {
  decision: Decision;
  score: number;
  reasons: string[];
}

const OWN_DOMAIN = "valmora.lab";
const URGENCY = /\b(urgent|immediately|right away|before \d|within \d+ (min|hour)|expire|suspend|closed today|act now|final notice|deadline)\b/i;
const CRED_ASK = /\b(verify your (mailbox|account)|confirm your password|sign in|log ?in|re-?enter your|one-time code|OTP|reset your password|update your (payment|bank) details|wire|change the (payee|account number)|gift card)\b/i;

function domainOf(addr: string): string {
  const m = /@([^>\s]+)/.exec(addr) ?? [];
  return (m[1] ?? addr).toLowerCase().trim();
}
function hostOf(url: string): string {
  try { return new URL(url).hostname.toLowerCase(); } catch { return url.toLowerCase(); }
}
// Levenshtein, small strings.
function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// A look-alike of our own domain: not exactly ours, but one edit away, or contains our brand with extra
// characters / digit substitution (va1mora, valmora-security.example, valmora.lab.evil.example).
export function looksLikeOwnDomain(domain: string): boolean {
  if (domain === OWN_DOMAIN || domain.endsWith("." + OWN_DOMAIN)) return false; // our own domain and its subdomains
  const brand = "valmora";
  const deDigit = domain.replace(/0/g, "o").replace(/1/g, "l");
  if (deDigit.includes(brand) && domain !== OWN_DOMAIN) return true;       // va1mora..., valmora-security...
  const label = domain.split(".").slice(-2).join(".");
  if (lev(label, OWN_DOMAIN) > 0 && lev(label, OWN_DOMAIN) <= 2) return true; // valmora.lab typo
  return false;
}
function isOwnDomain(domain: string): boolean { return domain === OWN_DOMAIN || domain.endsWith("." + OWN_DOMAIN); }

export function triage(email: Email): Triage {
  const reasons: string[] = [];
  let score = 0;
  const fromDomain = domainOf(email.from);

  // Strongest signal: the sender pretends to be our own domain (impersonation / spoof).
  const impersonatesOwn = looksLikeOwnDomain(fromDomain);
  if (impersonatesOwn) { score += 50; reasons.push(`sender domain ${fromDomain} impersonates ${OWN_DOMAIN}`); }

  // Authentication result, when the pipeline provides it.
  const authFail = email.authResult === "fail";
  if (authFail) { score += 40; reasons.push("SPF/DKIM/DMARC failed"); }

  // Credential / payment / code request.
  const credAsk = CRED_ASK.test(email.body) || CRED_ASK.test(email.subject);
  if (credAsk) { score += 25; reasons.push("asks for credentials, a code, or a payment change"); }

  // Urgency / deadline pressure.
  if (URGENCY.test(email.subject) || URGENCY.test(email.body)) { score += 15; reasons.push("urgency / deadline pressure"); }

  // Links to a look-alike domain, or a link whose host isn't ours while the mail claims to be internal.
  let lookalikeLink = false;
  for (const url of email.links ?? []) {
    const h = hostOf(url);
    if (looksLikeOwnDomain(h)) { lookalikeLink = true; score += 25; reasons.push(`link to look-alike host ${h}`); break; }
  }
  // An external sender with a bare sign-in link is mildly suspicious.
  if (!isOwnDomain(fromDomain) && !impersonatesOwn && (email.links ?? []).some((u) => /sign|login|verify|reset/i.test(u))) {
    score += 10; reasons.push("external sender with a sign-in link");
  }

  // --- tiered decision (design call 3) ---
  // BLOCK only when it is near-certainly a spoof of us AND it acts (cred ask or look-alike link). This is
  // where a false positive is least likely, so blocking a real customer is very unlikely.
  const nearCertainSpoof = (impersonatesOwn || authFail) && (credAsk || lookalikeLink);
  let decision: Decision;
  if (nearCertainSpoof) decision = "block";
  else if (score >= 40) decision = "human-review"; // the genuine "maybe" — a human decides, fast
  else if (score >= 15) decision = "warn";          // low but nonzero — deliver with a banner
  else decision = "deliver";

  return { decision, score, reasons };
}
