import { readFileSync } from "node:fs";
import { History } from "../src/risk.ts";
import { PayeeRegistry } from "../src/holdqueue.ts";
import { sweep, loadEvents } from "../src/sweep.ts";

const dir = new URL("./samples/", import.meta.url).pathname;
const sdir = new URL("../../sentinel/test/samples/", import.meta.url).pathname;
const normalLogins = loadEvents(readFileSync(sdir + "logins-normal.jsonl", "utf8"));
const replay = loadEvents(readFileSync(sdir + "takeover-replay.jsonl", "utf8"));

// 1. Build history from the normal month (known devices/cities per account).
const hist = new History();
for (const e of normalLogins) if ((e as any).result !== undefined) hist.learn(e as any);

console.log("== Replay: synthetic takeover from thousands of addresses ==");
const { result } = sweep(replay, hist);
console.log("  first case raised at:", result.firstCaseTs);
console.log("  first attack login at: 2027-03-12T02:00:00Z (from the log)");
console.log("  accounts with a case:", result.caseAccounts.length);
console.log("  transfers seen:", result.transfersSeen, "| held before leaving:", result.transfersHeld, "| passed:", result.transfersPassed);
console.log("  mule/wallet accounts found by fan-out query:", result.mules.length);
console.log("  top mules:", result.mules.slice(0, 5).map(m => `${m.account}(${m.senders} senders, ${m.total_pkr})`).join(", "));

// 2. Honest customers in a normal window: how many held by mistake?
const honest = loadEvents(readFileSync(dir + "transfers-normal.jsonl", "utf8"));
const payees = new PayeeRegistry();
const base = Date.parse("2027-03-10T00:00:00Z"); // seed known payees >24h before the honest transfers
for (const t of honest as any[]) if (t.to.startsWith("SYN-PAYEE-")) payees.add(t.account, t.to, base);
const { result: h } = sweep(honest, new History(), undefined, payees);
console.log("== Honest customers (no takeover) ==");
console.log("  honest transfers:", h.transfersSeen, "| held by mistake:", h.transfersHeld, "| passed:", h.transfersPassed);
