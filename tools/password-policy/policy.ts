// Modern password policy for Valmora's portal, following NIST SP 800-63B rather than the old
// complexity-and-rotation habits.
//
//   - Length over complexity: a long minimum, no "must have a symbol and a digit" rule. Long
//     passphrases beat short scrambled ones, and complexity rules push people to Password1!.
//   - No forced rotation: rotation is required only on evidence of compromise, not on a calendar.
//     Scheduled rotation makes people pick weaker, guessable variants.
//   - Screen against common and breached passwords, so the easy guesses are refused at the source.
//
// This returns every reason a password is refused, so the portal can tell the user all of them at once.
import { COMMON_PASSWORDS, isBreached } from "./wordlists.ts";

export type BreachCheck = (password: string) => boolean;

export interface PolicyOptions {
  minLength: number; // NIST floor is 8; Valmora's design call sets a long minimum.
  maxLength: number; // allow long passphrases; only cap to stop abuse (e.g. a megabyte of input).
  breachCheck: BreachCheck;
}

export const VALMORA_POLICY: PolicyOptions = {
  minLength: 15,
  maxLength: 128,
  breachCheck: isBreached,
};

export interface PolicyResult {
  ok: boolean;
  reasons: string[];
}

export function checkPassword(password: string, opts: PolicyOptions = VALMORA_POLICY): PolicyResult {
  const reasons: string[] = [];

  // Count by code points, so a long passphrase with accents or emoji is measured fairly.
  const length = [...password].length;
  if (length < opts.minLength) reasons.push(`too short: ${length} < ${opts.minLength} characters`);
  if (length > opts.maxLength) reasons.push(`too long: ${length} > ${opts.maxLength} characters`);

  if (COMMON_PASSWORDS.has(password.toLowerCase())) reasons.push("on the common-password list");
  if (opts.breachCheck(password)) reasons.push("found in a known breach");

  // Deliberately no rule that demands mixed case, digits or symbols: NIST 800-63B drops them.
  return { ok: reasons.length === 0, reasons };
}

// Rotation is event-driven, never scheduled. The portal calls this only when it has a reason
// (a breach hit, an admin reset, a suspected compromise) — never because N days passed.
export function mustRotate(reason: "breach" | "admin-reset" | "suspected-compromise" | "none"): boolean {
  return reason !== "none";
}
