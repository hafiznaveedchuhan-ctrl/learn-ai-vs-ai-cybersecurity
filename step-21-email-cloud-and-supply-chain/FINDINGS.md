# Step 21 findings — email, cloud and supply chain

Each finding ends in the loop: **find**, **attack** (lab only), **fix**, **prove** (a test that fails before
and passes after), **detect** (a rule that would catch it). Live attack runs (GoPhish, the scanners on the
lab) are done on the laptop; this file records the defences built here and what each proves.

## F-21-01 — the bank's mail can be spoofed

- **Find:** valmora.lab has no enforced SPF/DKIM/DMARC, so anyone can send mail as the bank — the classic
  way a lure reaches a teller.
- **Attack (lab):** send a forged-From mail from a host that isn't the bank's to a made-up staff inbox.
- **Fix:** publish SPF (`-all`), DKIM signing on the mail server, DMARC monitor → reject
  (`lab/configs/mail/`).
- **Prove:** genuine mail passes SPF+DKIM+DMARC; the spoof fails — the pass/fail test in instruction 3.
- **Detect:** `detections/wazuh/mail-auth-fail-t1566.json` fires on an inbound auth fail for valmora.lab.
- **Status:** fix ready; DMARC starts at `p=none` (monitor) and moves to reject once reports are clean.

## F-21-02 — a lure reaches a person

- **Find:** even with authentication, a look-alike domain (va1mora.example) or an external lure can land.
- **Attack (lab):** GoPhish campaign to made-up staff on the lab mail server only (laptop).
- **Fix:** the phishing-triage tool (`tools/phish-triage/`) scores reported mail and, per design call 3,
  blocks only a near-certain own-domain spoof, sends the genuine "maybe" to a human, warns on low risk.
- **Prove:** over the 120 labelled samples (`sentinel/test/samples/lures.jsonl`): 57 of 60 phishing flagged,
  **0 of 60 benign blocked**. 6 unit tests pass.
- **Detect:** same mail-auth-fail rule, plus the triage decision on each reported mail.
- **Status:** fix ready. Gap: 3 subtle lures delivered — add signals / tune thresholds (NOTES drill).

## F-21-03 — a secret is committed to code

- **Find:** a key or password in a repo is leaked the moment it lands; git history keeps it.
- **Attack (lab):** plant a fake key in a lab repo and commit it.
- **Fix:** gitleaks as a pre-commit hook (`lab/configs/supply-chain/pre-commit-gitleaks.sh`,
  `.gitleaks.toml`); real config moved to `.dev.vars` / `lab/secrets/` (git-ignored).
- **Prove:** the commit with the planted secret is blocked; a clean commit passes.
- **Detect:** `gitleaks detect` over history in `scan.sh` reports any that slipped in before the hook.
- **Status:** fix ready. A committed secret must be **rotated**, not just removed.

## F-21-04 — a cloud key can do more than its job

- **Find:** a broad key (account-wide) turns one leak into a full account compromise.
- **Attack (lab):** use a key outside its intended scope (read another bucket).
- **Fix:** least-privilege policy per key (`lab/configs/supply-chain/least-privilege-keys.md`) — e.g.
  object:put on one bucket only.
- **Prove:** the key writes its own bucket (succeeds) and fails to read another (denied).
- **Detect:** cloud audit log alert on a key acting outside its allowed resource/action.
- **Status:** fix ready (policy written; apply per the lab's cloud account).

## F-21-05 — a vulnerable dependency or base image

- **Find:** a dependency or container image with a known CVE brings the hole in with the code.
- **Attack (lab):** add a known-vulnerable package and a vulnerable base image to a lab project.
- **Fix:** upgrade/replace the package and the base image; block on scan in CI.
- **Prove:** OSV-Scanner and Trivy report it before the fix and report clean after (`scan.sh` → evidence/).
- **Detect:** the same scanners run on a schedule / in CI.
- **Status:** fix ready (scan config written; the planted-package run is on the laptop — no Docker here).
