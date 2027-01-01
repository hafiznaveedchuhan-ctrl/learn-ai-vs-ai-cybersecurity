// OTP policy (design call 2). Numbers live here so they're easy to audit and change.
export const OTP_POLICY = Object.freeze({
  codeLength: 6,
  expiryMs: 4 * 60_000,        // a code is good for 4 minutes
  maxAttempts: 3,              // transfer locks after 3 wrong tries
  // Cooling-off after a SIM or device change: 48h. During it, payees added since the change are capped, and
  // large transfers are held; older payees keep their normal limit.
  coolOffMs: 48 * 60 * 60_000,
  newPayeeCapMinor: 40_000_00, // cap (in minor units) on a payee added since the change, during the cool-off
  largeTransferMinor: 900_000_00, // a transfer at/above this is "large" and held during the cool-off
});
