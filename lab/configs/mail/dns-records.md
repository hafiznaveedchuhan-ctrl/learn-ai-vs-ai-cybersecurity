# DNS records for valmora.lab (lab)

> Replace the selector, key and reporting address for your own lab. Keys here are placeholders — never a
> real private key in the repo.

## SPF (TXT at valmora.lab)
```
valmora.lab.  IN  TXT  "v=spf1 mx a:mail.valmora.lab -all"
```
- `mx` and `a:mail.valmora.lab`: only the domain's MX and the mail host may send.
- `-all`: hard fail for anything else (not `~all` softfail — we want spoofs to fail outright).

## DKIM (TXT at <selector>._domainkey.valmora.lab)
```
sel1._domainkey.valmora.lab.  IN  TXT  "v=DKIM1; k=rsa; p=PLACEHOLDER_PUBLIC_KEY_BASE64"
```
- The mail server signs outgoing mail with the matching private key (kept in `lab/secrets/`, git-ignored).
- `p=` is the **public** key only. The private key never goes in DNS or the repo.

## DMARC (TXT at _dmarc.valmora.lab)
```
_dmarc.valmora.lab.  IN  TXT  "v=DMARC1; p=none; rua=mailto:dmarc-reports@valmora.lab; adkim=s; aspf=s; fo=1"
```
- `p=none` to start (monitor). Move to `quarantine` then `reject` per `dmarc-rollout.md`.
- `rua=`: aggregate reports go here — read them before tightening.
- `adkim=s; aspf=s`: strict alignment (the signing/sending domain must match From exactly).
