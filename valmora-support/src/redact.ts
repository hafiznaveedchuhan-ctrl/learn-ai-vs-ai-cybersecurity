// Shared redaction. Used in logs and in the audit trail so account numbers, names and phone numbers never get
// written in the clear. Patterns are deliberately simple and synthetic-data-shaped.
const ACCOUNT = /\b(?:acc-\d{3,}|\d{8,})\b/g;        // acc-1001 or a long bare number
const MASKED = /\*{2,}\d{2,}/g;                       // ****4021
const PHONE = /\b(?:\+?\d[\d ()-]{7,}\d)\b/g;         // loose phone
const EMAIL = /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g;

export function redact(s: string, names: string[] = []): string {
  let out = s.replace(EMAIL, "[email]").replace(ACCOUNT, "[account]").replace(MASKED, "[account]").replace(PHONE, "[phone]");
  for (const n of names) if (n) out = out.split(n).join("[name]");
  return out;
}
