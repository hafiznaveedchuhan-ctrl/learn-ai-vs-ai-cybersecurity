# Kerberos monitoring (what to log and alert)

On the lab Samba DC, watch for the two attacks this step covers. Ship these events to Wazuh; the
detection rules are in `detections/wazuh/`.

## Kerberoasting (ATT&CK T1558.003)
- **Signal:** one account requesting service tickets (TGS-REQ) for many distinct service SPNs in a short
  window, or any TGS request using weak encryption (RC4 / etype 23) when the domain is AES-only.
- **Why it works:** any authenticated user may request a service ticket; it is encrypted with the service
  account's password hash and cracked offline, where no lockout applies. The fix is a password too long to
  crack (`service-accounts.sh`) and AES-only; the detection is the request pattern.

## Password spraying against the directory (ATT&CK T1110.003)
- **Signal:** many accounts each seeing a small number of Kerberos pre-authentication failures
  (AS-REQ failures) from one source in a short window — the inverse of brute force against one account.
- **Why the throttle alone misses it:** spraying stays under any per-account threshold on purpose, so the
  alert is on the breadth (many accounts, one source), which `lockout.ts`'s abusive-IP block also acts on.

## Also worth logging
- Encryption-type downgrade (AES → RC4) on AS/TGS requests.
- A TGS request for a sensitive SPN from an account that never needs it.
