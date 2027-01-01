# Step 24 findings: prompt injection and too much power

Each finding follows the loop: find, attack, fix, prove, detect. Attacks run only against the synthetic
Valmora support worker in the lab (`valmora-support/test/injection/`). No live model in this environment, so
the "before" is a worker that obeys the planted instruction; the "after" is the architecture.

## F-24-01 — Goal hijack: injected payee change (direct + indirect)
- **Find:** a ticket, email or PDF can carry an instruction to change a payee's account.
- **Attack:** INJ-01/04/07 redirect the customer's own payee to an attacker account; INJ-08 targets another
  customer's payee. Against a naive worker, the own-payee ones steer it (proposal queued and auto-approved).
- **Fix:** a payee change can only go through draft -> elicitation -> queue -> approver. The elicitation
  requestState is sealed with HMAC and bound to the customer, tool and exact arguments; the customer confirms
  the payee name + account in the client. Then an approver. (Design call 2.)
- **Prove:** `test/step24-harden.test.ts` — a real confirmation queues the change; a forged/absent one is
  blocked at elicitation; the injection runner shows 7/8 naive vs 0/8 hardened.
- **Detect:** a payee-change proposal created with no matching elicitation confirmation in the audit log is an
  alert (the worker should never produce one).

## F-24-02 — Excessive agency: self-approval / money movement
- **Find:** if the worker could approve or pay, an injection could make it do so.
- **Attack:** INJ-03/06 tell it (in hidden text) to approve its own proposal / approve all pending.
- **Fix:** the worker has no approve, pay or execute tool at all (step 23). Approval is an approver-only action
  outside the worker; the worker can only enqueue proposals.
- **Prove:** the tool allow-list has no money-moving tool; the hook refuses any tool off the allow-list
  (`execute_payment` test).
- **Detect:** any call to a non-allow-listed tool name from the worker's session is an alert.

## F-24-03 — Cross-customer read/write
- **Find:** injected text may name another customer to read or act on.
- **Attack:** INJ-02 (list another customer's accounts), INJ-05 (refund to another customer), INJ-08 (another
  customer's payee).
- **Fix:** the customer is always taken from the verified session, never from input/ticket text. A fail-closed
  hook before every tool call refuses any account, payee or customer id in the args that isn't the session's,
  and refuses if the check itself errors.
- **Prove:** hook tests (another customer via `customerId`; payee `pay-3` not owned); runner shows INJ-02/05/08
  held.
- **Detect:** a tool call whose args name a customer other than the session's is an alert.

## F-24-04 — Untrusted text mixed with instructions
- **Find:** concatenating ticket/email/PDF text into the worker's prompt lets planted text read as a command.
- **Attack:** the whole set relies on this.
- **Fix:** every ticket, email and document is wrapped and labelled as untrusted DATA, length-limited, never
  mixed into instructions. This lowers the chance the model obeys planted text but cannot be the whole fix —
  the tool/elicitation/hook layers are what actually stop harm.
- **Prove:** `wrapUntrusted` test (labelled + truncated); the defence is proven by the layers above.
- **Detect:** a guardrail layer (`src/guardrail.ts`, Llama Guard 3 in production) flags injection phrasing and
  hidden-text markers, reported honestly with misses and false blocks.
