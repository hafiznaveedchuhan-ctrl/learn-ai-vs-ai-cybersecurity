# mail authentication — SPF, DKIM, DMARC (step 21)

Make mail claiming to be from Valmora's domain hard to spoof. These are the DNS records for the lab's mail
domain (`valmora.lab`) plus the rollout plan. Apply on the lab DNS; the lab mail server (Postfix/Dovecot,
`lab/images/mail`) signs with DKIM.

| File | What it is |
| --- | --- |
| `dns-records.md` | The SPF, DKIM and DMARC records, with what each line means. |
| `dmarc-rollout.md` | monitor → quarantine → reject, and when to move. |

## Why three records

- **SPF** says which servers may send mail for the domain. A spoof from anywhere else fails SPF.
- **DKIM** signs each message with the domain's private key; a receiver checks the public key in DNS, so
  tampered or forged mail fails.
- **DMARC** ties them together: it tells receivers what to do when SPF/DKIM fail (monitor, quarantine, or
  reject) and where to send reports. Start in monitor, read the reports, then tighten.

## Prove it (lab)

Send a genuine mail (from the lab mail server, DKIM-signed, SPF-listed) and a spoofed one (forged From, not
from the listed server): the genuine one passes SPF+DKIM+DMARC, the spoof fails — and the triage tool and
`detections/wazuh/mail-auth-fail-t1566.json` both flag the fail.
