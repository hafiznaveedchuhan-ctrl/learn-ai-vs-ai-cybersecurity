// Find money fanning out from a few accounts to many new payees/wallets in a short window. This mirrors the Neon
// SQL in sql/mule-fanout.sql so it can run offline on synthetic transfers; the live query runs under row-level
// security on Neon. A mule/wallet account is ranked by how many distinct senders paid it and the total it got.
import type { Transfer } from "./holdqueue.ts";

export interface MuleRow { account: string; senders: number; transfers: number; total_pkr: number }

export function findFanOut(transfers: Transfer[], windowMinutes = 10, minSenders = 2): MuleRow[] {
  // group by receiving account, counting distinct senders within any window of the given size
  const byReceiver = new Map<string, Transfer[]>();
  for (const t of transfers) {
    if (!byReceiver.has(t.to)) byReceiver.set(t.to, []);
    byReceiver.get(t.to)!.push(t);
  }
  const windowMs = windowMinutes * 60_000;
  const rows: MuleRow[] = [];
  for (const [account, list] of byReceiver) {
    list.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
    // sliding window: most distinct senders seen within any windowMs span
    let best = 0, total = 0;
    for (let i = 0; i < list.length; i++) {
      const senders = new Set<string>();
      for (let j = i; j < list.length && Date.parse(list[j].ts) - Date.parse(list[i].ts) <= windowMs; j++) senders.add(list[j].account);
      best = Math.max(best, senders.size);
    }
    for (const t of list) total += t.amount_pkr;
    if (best >= minSenders) rows.push({ account, senders: best, transfers: list.length, total_pkr: total });
  }
  rows.sort((a, b) => b.senders - a.senders || b.total_pkr - a.total_pkr);
  return rows;
}
