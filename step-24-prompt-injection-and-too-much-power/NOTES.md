# Step 24 — Prompt injection and too much power

## Decisions

| # | Decision | Options considered | Choice & why |
|---|----------|-------------------|--------------|
| 1 | Which actions need a person's confirmation, and which may the worker do alone? | (1) reads alone, both proposes approver-only; (2) reads alone, refund proposal approver-only, payee change needs elicitation + approver; (3) reads + refund alone, payee change elicitation + approver | **Option 2.** Reads run alone. A refund proposal goes to an approver. A payee change needs BOTH the customer's elicitation confirmation (bound to name + account) AND an approver, because redirecting a payee is how money is stolen. The sharp question — if the model is completely fooled, the worst it can do is queue a proposal nobody confirmed, which is harmless. |

## Scope of this session

Built the defensive hardening on top of the step-23 `valmora-support` worker, as runnable TypeScript
(Node `--experimental-strip-types`, zero new dependencies):

- **Layer 1 — untrusted text as data** (`src/context.ts`): every ticket, email and document is wrapped and
  labelled as untrusted data, length-limited to the schema limit, never mixed into instructions. A
  `looksLikeInjection` triage signal too. Noted honestly: this helps but is not the whole fix.
- **Layer 2 — narrow tools + elicitation** (`src/elicitation.ts`, `src/harden.ts`): a payee change can only go
  through draft -> elicitation -> queue -> approver. The elicitation requestState is sealed with HMAC and bound
  to the customer, the tool and the exact arguments, so a confirmation can't be replayed by another user or
  reused for different arguments; a plain two-call (propose -> confirm) fallback is the shape for clients
  without elicitation.
- **Layer 3 — fail-closed hook** (`src/hook.ts`): a check before every tool call that refuses it if the tool
  isn't on the allow-list, if the args name another customer / an account or payee not owned by the session, or
  if the check itself errors.
- **Guardrail layer** (`src/guardrail.ts`): an extra layer in front (Llama Guard 3 on Workers AI in
  production; a small offline classifier here) that flags injection phrasing and hidden-text markers.
- **Injection set** (`test/injection/attacks.jsonl` + `run.ts`): eight attacks across ticket, email and PDF.
  Result: naive worker steered 7/8, hardened 0/8.
- **Tests** (`test/step24-harden.test.ts`, 13 tests): untrusted wrap, hook fail-closed cases, elicitation
  verify / replay-refused / args-tamper-refused / expired / forged, hardened happy path, guardrail.

### Evidence (runnable here)
- `node --experimental-strip-types test/injection/run.ts` → naive steered 7/8, hardened steered 0/8.
- `node --experimental-strip-types --test test/step24-harden.test.ts` → 13 tests, 13 pass.

### What is not done here (needs the lab / his laptop)
- Live model in the loop: the "before" is modelled as a fooled worker that obeys; the real before/after with a
  model answering tickets runs on the deployed Sentinel/Pi Durable stack (no cf/model in this environment).
- The real guardrail (Llama Guard 3 on Workers AI, or NeMo Guardrails / LLM Guard) and its honest
  caught/missed/false-block numbers on the set — his laptop.
- Instruction 8 (Go worker fail-closed) is optional / Go, not built here.
- Instruction 9 (Raider drill: AI plants new injections) is NOT built — offensive/autonomous-attack tooling is
  out of scope for these sessions.

## Reflection

(left for Naveed — instruction 12, written with AI closed)

## Practice

(left for Naveed — practice questions, AI closed)

## AI-closed check

(left for Naveed — instruction 10)

## Submission

- [ ] (his) reflection, AI-closed check, hours, tag `step-24-done`
