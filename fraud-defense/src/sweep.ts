// Sentinel's sweep: feed a stream of synthetic logins + transfers through the risk signals, the new-payee wait
// and the hold queue, then run the fan-out query. Returns, with times: when the first case was raised, how many
// transfers were held before any money left, which mule accounts the query found, and how many honest customers
// were held by mistake.
import { History, Velocity, FailTracker, scoreLogin, DEFAULT_THRESHOLDS } from "./risk.ts";
import type { Login, Thresholds } from "./risk.ts";
import { PayeeRegistry, HoldQueue } from "./holdqueue.ts";
import type { Transfer } from "./holdqueue.ts";

export interface PayeeAdded { ts: string; account: string; payee: string; type: "payee_added" }
type Event = Login | Transfer | PayeeAdded;
import { findFanOut } from "./mule-query.ts";
import type { MuleRow } from "./mule-query.ts";

export interface SweepResult {
  firstCaseTs: string | null; firstRiskyLoginTs: string | null;
  transfersSeen: number; transfersHeld: number; transfersPassed: number;
  mules: MuleRow[]; caseAccounts: string[];
}

const CASE_SCORE = 5; // a login at/above this opens a case

export function sweep(
  events: Event[], hist: History, th: Thresholds = DEFAULT_THRESHOLDS,
  payees = new PayeeRegistry(),
): { result: SweepResult; queue: HoldQueue } {
  const vel = new Velocity(10), fails = new FailTracker(), queue = new HoldQueue();
  const riskyAccounts = new Set<string>(); // accounts with a recent high-risk login
  let firstCaseTs: string | null = null, firstRiskyLoginTs: string | null = null;
  const caseAccounts = new Set<string>();
  let held = 0, passed = 0, seen = 0;
  const transfers: Transfer[] = [];

  for (const ev of events as Event[]) {
    const kind = (ev as any).type;
    if (kind === "payee_added") {
      const p = ev as PayeeAdded;
      payees.add(p.account, p.payee, Date.parse(p.ts)); // register the new payee so the 24h wait applies
      continue;
    }
    if (kind === "transfer") {
      const t = ev as Transfer; seen++; transfers.push(t);
      const now = Date.parse(t.ts);
      const d = queue.decide(t, payees, riskyAccounts.has(t.account), now);
      if (d.action === "hold") held++; else passed++;
      continue;
    }
    // otherwise a login (has result)
    const l = ev as Login;
    const s = scoreLogin(l, hist, vel, fails, th);
    if (l.result === "success") hist.learn(l);
    if (s.score >= CASE_SCORE) {
      if (!firstCaseTs) firstCaseTs = l.ts;
      if (!firstRiskyLoginTs) firstRiskyLoginTs = l.ts;
      caseAccounts.add(l.account);
      riskyAccounts.add(l.account);
    }
  }
  const mules = findFanOut(transfers, 10, 2);
  return { result: { firstCaseTs, firstRiskyLoginTs, transfersSeen: seen, transfersHeld: held, transfersPassed: passed, mules, caseAccounts: [...caseAccounts] }, queue };
}

// Load a .jsonl file of events.
export function loadEvents(text: string): Event[] {
  return text.trim().split("\n").filter(Boolean).map(l => JSON.parse(l));
}
