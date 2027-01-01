# supply chain — secrets, keys, dependencies (step 21)

Close the three doors that bypass the network: a secret committed to code, an over-scoped cloud key, and a
vulnerable dependency or container.

| File | What it is |
| --- | --- |
| `.gitleaks.toml` | gitleaks config — what counts as a secret; used in the pre-commit hook. |
| `pre-commit-gitleaks.sh` | a pre-commit hook that blocks a commit containing a secret. |
| `least-privilege-keys.md` | scope each cloud key to one job; examples of a bucket-write-only key. |
| `scan.sh` | run gitleaks, Trivy and OSV-Scanner; write reports to `evidence/`. |

## The rules

- **A committed secret is a leaked secret.** Git keeps history, so removing a key in a later commit does
  not un-leak it — it sat in the repo and may have been cloned or scraped. The only fix is to **rotate**
  (revoke the old key, issue a new one) and keep it out of code from then on. The hook stops the next one.
- **Least privilege for keys.** A key that can write one bucket cannot empty the account if it leaks. Scope
  every key to the one action and resource it needs.
- **Watch what you depend on.** Trivy and OSV-Scanner check dependencies and container images against known
  vulnerabilities; a planted vulnerable package must be found and fixed (upgrade or replace), then re-scanned.

## Prove it (lab)

- Plant a fake key in a lab repo → the pre-commit hook blocks the commit (gitleaks).
- Plant a vulnerable package → `scan.sh` (Trivy/OSV) reports it → upgrade → re-scan shows it gone.
- Show a bucket-write-only key writing its bucket and failing to read another (least privilege).
