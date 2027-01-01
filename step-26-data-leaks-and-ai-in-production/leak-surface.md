# Data-leak & production surface (step 26)

Running AI in production is where security, governance and money meet. An auditor asks two things: can it leak
customer data, and can you show what it did?

| Channel | Leak / risk | Control |
| --- | --- | --- |
| Answer text (markdown link) | account number in a URL the client fetches | output filter blocks sensitive data in links |
| Answer text (image URL) | data smuggled in an image the client renders | output filter blocks sensitive data in images |
| Outbound destination | data sent to an attacker host | egress allow-list of permitted hosts |
| Logs | account/name/phone written in the clear | redaction before write (worker + Sentinel) |
| API key in a repo | leaked key = someone else's bill + access | rotate first, then scope to one job with a spend limit; keys in secrets only |
| Model calls | invisible, uncontrolled, unbounded | model gateway: log + per-tool access + model-host allow-list + budget + rate limit |
| The audit trail itself | storing data in/out becomes a new leak | record kind + redacted preview + salted hash; re-hash proves value without storing it |

"What did the agent do?" is answered from the audit trail: `replay(user)` gives every step in order with its
cost, and a re-hash proves which value a row touched — without the trail ever holding the raw account number.
