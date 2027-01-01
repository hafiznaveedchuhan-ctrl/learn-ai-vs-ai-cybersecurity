// The bridge is the only path from an approved decision to a real action, and it is deliberately narrow:
//  - an allow-list of action types Sentinel may ever propose (everything else is refused, even if approved);
//  - a playbook that maps each allowed action to a concrete, reversible step;
//  - every call SIGNED (so the SOC can tell a real Sentinel action from a forged one) and every refusal logged;
//  - an emergency stop: once pulled, the bridge runs nothing until a person clears it.
// The bridge never moves money and never runs a raw command from text; it only dispatches named, allow-listed steps.
import { createHmac } from "node:crypto";

export const ALLOWED = new Set<string>([
  "isolate_host", "block_source", "block_egress", "disable_account", "revoke_app_grant", "hold_transfer", "raise_to_person",
]);
const PLAYBOOK: Record<string, string> = {
  isolate_host: "move host to the quarantine VLAN (reversible: move back)",
  block_source: "add source IP to the edge deny-list (reversible: remove)",
  block_egress: "drop the host's outbound traffic at the firewall (reversible: restore)",
  disable_account: "set the account to disabled and force a reset (reversible: re-enable)",
  revoke_app_grant: "revoke the OAuth grant (reversible: the user re-grants)",
  hold_transfer: "move the transfer to the hold queue for an approver (reversible: release)",
  raise_to_person: "page the on-call and attach the evidence (no system change)",
};

export interface BridgeResult { ok: boolean; action: string; step?: string; signature?: string; refused?: string }

export class Bridge {
  private key: string; private stopped = false; readonly log: { at: string; action: string; ok: boolean; why?: string }[] = [];
  constructor(signingKey: string) { this.key = signingKey; }
  emergencyStop(reason: string) { this.stopped = true; this.log.push({ at: new Date().toISOString(), action: "EMERGENCY_STOP", ok: true, why: reason }); }
  clearStop(by: string) { this.stopped = false; this.log.push({ at: new Date().toISOString(), action: "clear_stop", ok: true, why: `cleared by ${by}` }); }
  private sign(action: string, incidentId: string): string { return createHmac("sha256", this.key).update(`${incidentId}|${action}`).digest("hex").slice(0, 16); }

  // run an approved action. Refuses if stopped, if the action is not allow-listed, or if no person approved it.
  run(incidentId: string, action: string, approvedBy?: string): BridgeResult {
    if (this.stopped) { const r = { ok: false, action, refused: "emergency stop is active" }; this.log.push({ at: new Date().toISOString(), action, ok: false, why: r.refused }); return r; }
    if (!approvedBy) { const r = { ok: false, action, refused: "no person approved this action" }; this.log.push({ at: new Date().toISOString(), action, ok: false, why: r.refused }); return r; }
    if (!ALLOWED.has(action)) { const r = { ok: false, action, refused: `action not on the allow-list` }; this.log.push({ at: new Date().toISOString(), action, ok: false, why: r.refused }); return r; }
    const step = PLAYBOOK[action]; const signature = this.sign(action, incidentId);
    this.log.push({ at: new Date().toISOString(), action, ok: true });
    return { ok: true, action, step, signature };
  }
}
