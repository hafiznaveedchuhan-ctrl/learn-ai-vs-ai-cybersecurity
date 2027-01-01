# Web application firewall: the second layer (step 16)

`valmora-portal.conf` holds ModSecurity v3 virtual patches for Valmora's portal, to sit **after** the OWASP Core
Rule Set. Per my design call (firewall first, then code), these go up in minutes to stop an active attack, but
the code fix in `tools/secure-patterns` is the primary control. A virtual patch buys time; it is not the fix.

Enable in front of the portal (nginx/Apache with libmodsecurity, or the lab edge):

```
SecRuleEngine On
Include /etc/modsecurity/crs/crs-setup.conf
Include /etc/modsecurity/crs/rules/*.conf
Include /path/to/lab/configs/waf/valmora-portal.conf
```

**What each rule protects while the code is still broken, and what could get past it** (also in step NOTES.md):

| Rule | Protects | Could get past |
| --- | --- | --- |
| 9000101 injection on login/search | the two fields an attacker hits first | injection through another parameter the rule doesn't name; only parameterised queries close it everywhere |
| 9000201 IDOR on /api/accounts | flags a path id that differs from the session's account | anything the edge can't see the owner of; the server-side ownership check is the real control |
| 9000301 script payload in echoed fields | obvious reflected XSS | a cleverly encoded payload, or stored XSS; output encoding + CSP is the fix |
| 9000302 missing CSP (alert) | warns if the portal stops sending a CSP | nothing — it only warns |

Test each rule with the code fix removed: the attack should be blocked by the WAF, then blocked by the code
when the fix is back.
