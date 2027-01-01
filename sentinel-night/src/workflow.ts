// The night-shift incident workflow. Sentinel never acts on its own: it moves an incident through fixed states
// and STOPS at wait_approval. A person (or, by day, an analyst) approves the one proposed action; only then does
// the workflow reach act -> verify -> report. An escalate decision enters the workflow; close/insufficient do not
// (they are recorded and the night ends for that case). This is how a night-shift agent stays proposal-only.
import type { Decision } from "./triage.ts";

export type State = "investigate" | "propose" | "wait_approval" | "act" | "verify" | "report" | "closed";
export interface Step { at: string; state: State; note: string }
export interface Approval { by: string; approved: boolean; at: string }

export class Incident$ {
  readonly id: string;
  private _state: State = "investigate";
  private decision?: Decision;
  readonly trail: Step[] = [];
  private approval?: Approval;
  constructor(id: string) { this.id = id; }
  get state(): State { return this._state; }
  private log(state: State, note: string) { this._state = state; this.trail.push({ at: new Date().toISOString(), state, note }); }

  // bring a triage decision in. Only an escalate proposes an action and waits; the others are recorded and closed.
  intake(d: Decision): State {
    this.decision = d; this.log("investigate", d.reason);
    if (d.outcome !== "escalate") { this.log("closed", `no action: ${d.outcome}`); return this._state; }
    this.log("propose", `proposed: ${d.proposed ?? "raise to a person"}`);
    this.log("wait_approval", "waiting for a person to approve the proposed action");
    return this._state;
  }
  // a person's decision. Reject -> closed, nothing done. Approve -> act only now.
  decide(by: string, approved: boolean): State {
    if (this._state !== "wait_approval") throw new Error(`cannot approve from ${this._state}`);
    this.approval = { by, approved, at: new Date().toISOString() };
    if (!approved) { this.log("closed", `rejected by ${by}; nothing done`); return this._state; }
    this.log("act", `approved by ${by}; carrying out the proposed action`);
    return this._state;
  }
  // after the (bridge-run) action, record what was verified, then report and close.
  verify(result: string): State { if (this._state !== "act") throw new Error(`cannot verify from ${this._state}`); this.log("verify", result); this.log("report", "night-shift report written"); this.log("closed", "done"); return this._state; }
  get proposedAction(): string | undefined { return this.decision?.proposed; }
  get approvedBy(): string | undefined { return this.approval?.approved ? this.approval.by : undefined; }
}
