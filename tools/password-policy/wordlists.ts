// Small, illustrative lists. The real portal loads a common-password list (for example the SecLists
// top-100k) and checks a breach corpus (Have I Been Pwned's k-anonymity range API, so the password
// itself never leaves the portal). Here a short list stands in so the tests run with no network.

// A few of the most-guessed passwords. NIST SP 800-63B asks that chosen passwords be screened against
// a list like this and rejected.
export const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  "password", "password1", "password123", "123456", "12345678", "123456789",
  "qwerty", "qwerty123", "letmein", "welcome", "welcome1", "admin", "admin123",
  "iloveyou", "monkey", "dragon", "football", "valmora", "valmora123", "changeme",
]);

// Stand-in for "has this exact password appeared in a known breach?". The portal answers this from the
// HIBP range API by SHA-1 prefix; the value is never sent whole. The test passes its own predicate.
const BREACHED: ReadonlySet<string> = new Set([
  "sunshine2019", "liverpool", "trustno1", "hunter2", "summer2021",
]);

export function isBreached(password: string): boolean {
  return BREACHED.has(password.toLowerCase());
}
