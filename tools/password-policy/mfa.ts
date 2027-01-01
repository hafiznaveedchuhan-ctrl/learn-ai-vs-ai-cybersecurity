// Second factor and passkeys, by Valmora's design call: passkeys are offered to everyone and required
// for admin accounts; a second factor is required for every sign-in.
//
//   - A passkey (WebAuthn/FIDO2) is bound to the site's origin, so a look-alike phishing page gets
//     nothing. That is why admins, who can do the most damage, must use one.
//   - A TOTP code (the six digits from an app) is a real second factor, but it can be typed into a fake
//     page, so it is allowed for staff and never counts as admin-grade.
//
// This is the gate the portal applies after the password check passes. It decides, from the account's
// role and the factor presented, whether sign-in may complete.

export type Role = "analyst" | "approver" | "ciso";
export type Factor = "passkey" | "totp" | "none";

const ADMIN_ROLES: ReadonlySet<Role> = new Set(["ciso"]);

export function isAdmin(role: Role): boolean {
  return ADMIN_ROLES.has(role);
}

export interface MfaResult {
  ok: boolean;
  reason?: string;
}

// Returns whether sign-in may complete given the role and the second factor actually presented.
export function checkSecondFactor(role: Role, factor: Factor): MfaResult {
  if (isAdmin(role)) {
    // Admins must use a phishing-resistant passkey — nothing else is accepted.
    if (factor !== "passkey") return { ok: false, reason: "admin accounts require a passkey" };
    return { ok: true };
  }
  // Everyone else must present a second factor; a passkey is offered and preferred, TOTP is accepted.
  if (factor === "none") return { ok: false, reason: "a second factor is required" };
  return { ok: true };
}

// Passkeys are offered to every account, whatever the role.
export function passkeyOffered(_role: Role): boolean {
  return true;
}
