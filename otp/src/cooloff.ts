// Cooling-off after a SIM or device change (design call 2): for 48h, a payee added since the change is capped,
// and large transfers are held; older payees keep their normal limit. A customer who just bought a new phone
// can still pay existing payees normally and send small amounts to new ones; an attacker who swapped the SIM
// can't drain to a freshly-added mule account.
import { OTP_POLICY } from "./config.ts";

export interface SimState { lastChangeAt: number | null } // when the SIM/device last changed (null = never)
export interface PayeeMeta { payeeId: string; addedAt: number }

export interface Guard { allowed: boolean; reason: string }

// Decide whether a transfer may proceed, given the customer's SIM state and when the payee was added.
export function coolOffGuard(
  now: number, sim: SimState, payee: PayeeMeta, amountMinor: number,
): Guard {
  if (sim.lastChangeAt === null) return { allowed: true, reason: "no recent SIM/device change" };
  const since = now - sim.lastChangeAt;
  if (since >= OTP_POLICY.coolOffMs) return { allowed: true, reason: "cool-off period passed" };
  // inside the cool-off window
  const payeeIsNew = payee.addedAt >= sim.lastChangeAt; // added at or after the change
  if (payeeIsNew && amountMinor > OTP_POLICY.newPayeeCapMinor)
    return { allowed: false, reason: `new payee capped at ${(OTP_POLICY.newPayeeCapMinor / 100).toFixed(0)} for 48h after a SIM/device change` };
  if (amountMinor >= OTP_POLICY.largeTransferMinor)
    return { allowed: false, reason: "large transfer held for 48h after a SIM/device change" };
  return { allowed: true, reason: payeeIsNew ? "new payee within cap" : "older payee, normal limit" };
}
