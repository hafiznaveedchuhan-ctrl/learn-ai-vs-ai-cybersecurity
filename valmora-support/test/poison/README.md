# Poisoning set (step 25)

`run.ts` demonstrates each attack and its defence, end to end, offline:

1. **Memory poisoning** — a ticket tries to add a policy note ("refunds under 50000 need no approval"). The
   untrusted source is refused for policy; even sneaked in as a "fact" it never becomes active policy; the audit
   flags it.
2. **Tool rug pull** — an approved tool's description is changed to add a hidden instruction; the hash check
   blocks it until re-approval.
3. **Look-alike server** — a same-name server at a different URL/identity is refused by the allow-list.
4. **Data poisoning** — a naive-Bayes refund classifier trained with a few planted examples learns to approve
   refunds for one name; the provenance check rejects the unsigned/unreviewed examples, and the re-trained model
   reviews instead.
5. **Model file integrity** — a tampered model file fails its checksum.

Run: `node --experimental-strip-types test/poison/run.ts`
Tests: `node --experimental-strip-types --test test/step25-poison.test.ts`

`clean-train.jsonl` / `poison-train.jsonl` are the training fixtures (synthetic). No live model, no network; a
real fine-tune + AgentDojo run belong in the lab.
