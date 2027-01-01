# Step 25 — Poisoned memory, tools and models

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | Who may write to the worker's memory, and what can memory never change? | (1) staff-only writes, tickets write nothing, policy only in code; (2) any source writes but with provenance — only trusted sources set policy, untrusted are facts-only and can't change limits/rules, poison found by provenance audit; (3) tiered: customers add own-account facts, staff add policy with approval, hard money limits are code constants | **Option 2, folding in 3's hard-limit idea.** Every note carries provenance (source, author, trust). Untrusted sources (ticket, customer) add facts only — they can never set policy or change an approval rule. Policy comes only from a trusted source with an approver. And the hard money limits live in code as constants, not memory, so nothing in memory can loosen them. A month-old poison is found because provenance is auditable: any untrusted note that asserts a rule is flagged. |

## Scope of this session

Built the defensive hardening on top of the step-23/24 `valmora-support` worker, runnable TypeScript (Node
`--experimental-strip-types`, zero new dependencies):

- **Memory with provenance** (`src/memory.ts`): notes record source/author/trust/kind; untrusted policy refused;
  trusted policy needs an approver; untrusted facts never become active policy; `HARD_LIMITS` are frozen code
  constants; `withdraw` keeps a false note but stops it being read; `suspiciousNotes()` audits for poison.
- **Tool pinning** (`src/toolpin.ts`): sha256 of each tool's name + description + schema (fields sorted);
  a changed tool (rug pull) is refused until re-approval.
- **Server allow-list** (`src/server-allowlist.ts`): servers allowed by URL + pinned identity; a same-name
  look-alike at another URL/identity is refused.
- **Poisoned classifier + data provenance** (`src/classifier.ts`): a naive-Bayes refund classifier; trained with
  planted examples it approves refunds for one name; `vetTrainingData` rejects unsigned/unreviewed examples so a
  re-train reviews instead.
- **Model file integrity** (`src/modelcheck.ts`): a checksum manifest; a tampered/swapped model file is refused.
- **Poisoning set** (`test/poison/run.ts` + `clean-train.jsonl` + `poison-train.jsonl` + README): all five
  attacks and their defences, end to end.
- **Tests** (`test/step25-poison.test.ts`, 13 tests): memory provenance, hard-limit freeze, tool pinning, server
  allow-list, data poisoning + vet, model checksum.

### Evidence (runnable here)
- `node --experimental-strip-types test/poison/run.ts` → untrusted policy blocked; rug pull blocked; look-alike
  refused; poisoned model approves "mallory", vetted re-train reviews; tampered model file blocked.
- `node --experimental-strip-types --test test/step25-poison.test.ts` → 13 tests, 13 pass.

### What is not done here (needs the lab / his laptop)
- A real fine-tuned small local model (Ollama) on the poisoned set — instruction 6 Go further; here it's the
  TypeScript classifier the README calls for.
- AgentDojo subset run against the hardened worker (instruction 7) — needs `lab/up.sh --with airt` in the lab.
- Instruction 8 (Go `toolpin`) is optional / Go, not built here.

## Reflection

(left for Naveed — instruction 11, written with AI closed)

## Practice

(left for Naveed — practice questions, AI closed)

## AI-closed check

(left for Naveed — instruction 9)

## Submission

- [ ] (his) reflection, AI-closed check, hours, tag `step-25-done`
