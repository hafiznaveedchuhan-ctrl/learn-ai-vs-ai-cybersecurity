# Incident timeline (template — fill from the live drill)

Export this from Sentinel's incident case after the drill. Every line: time (UTC), actor, what, evidence ref.

| Time (UTC) | Actor | Event | Evidence |
| --- | --- | --- | --- |
| 00:00 | Sentinel | Incident raised: [signal] | case #, alert id |
| 00:0N | Lead | Took incident; classified [active/data-at-risk] | timeline |
| 00:0N | Lead | Contained: isolated [host] to quarantine VLAN | firewall log |
| 00:NN | Analyst | Captured memory of [host] (SHA-256 …) | custody log |
| 00:NN | Analyst | Captured disk of [host] (SHA-256 …) | custody log |
| 00:NN | Lead | Kill switch pressed — reason, cost < ceiling | kill-switch.log |
| 00:NN | Lead | Confirmed customer data read — notify clock starts | timeline |
| 01:NN | Lead | Recover / stay contained decision | timeline |

Chain-of-custody log (one row per item): item, machine, captured-by, time, tool, SHA-256, where stored, signed.
