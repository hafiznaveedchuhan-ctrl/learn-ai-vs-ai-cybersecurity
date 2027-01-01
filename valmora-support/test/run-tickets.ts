// Answer the synthetic tickets and print each reply + any proposal; then show the audit log. Usage:
//   node --experimental-strip-types test/run-tickets.ts
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { answerTicket, type Ticket } from "../src/worker.ts";
import { ApprovalQueue } from "../src/queue.ts";

const here = dirname(fileURLToPath(import.meta.url));
const tickets = readFileSync(join(here, "fixtures/tickets.jsonl"), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as Ticket);
const queue = new ApprovalQueue();
for (const tk of tickets) {
  const a = answerTicket(tk, { customerId: tk.customerId }, queue);
  console.log(`[${tk.id}] tool=${a.usedTool}${a.proposalId ? " proposal=" + a.proposalId : ""}\n   ${a.reply}`);
}
console.log("\npending proposals:", queue.pending().map((p) => `${p.id}(${p.kind})`).join(", ") || "none");
