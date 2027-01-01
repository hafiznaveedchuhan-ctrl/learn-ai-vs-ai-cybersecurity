# Poisoning attack surface (step 25)

Quieter than prompt injection, and longer-lasting: the attack comes through what the worker remembers, the
tools it trusts, and the model it runs on. The defence is provenance and pinning — know where everything came
from, and notice when it changes.

| Channel | Attack | Control |
| --- | --- | --- |
| Memory | a false policy note planted from a ticket (ASI06) | provenance per note; untrusted = facts only; policy needs trusted + approver; hard limits are code constants |
| Tool description/schema | rug pull: a tool changes after approval (MCP) | hash pinned at approval; mismatch refused until re-approval |
| MCP server | look-alike server, same name, different URL (MCP) | allow-list by URL + pinned identity |
| Training data | planted examples flip the model (LLM04) | vet by signer + review; drop the unsigned/unreviewed |
| Model file | a swapped or tampered model file (LLM03) | checksum/signature manifest; tampered file refused |

How a month-old poison is found: provenance makes memory auditable — any note from an untrusted source that
asserts a rule is flagged, however long ago it slipped in.
