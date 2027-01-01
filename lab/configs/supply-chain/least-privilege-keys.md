# Least-privilege cloud keys (step 21)

A cloud key should do one job. If a key that can write one bucket leaks, the attacker gets that bucket — not
the account. Scope every key to the one action and the one resource it needs.

## Example: a bucket-write-only key (Cloudflare R2 / S3-style)

The Sentinel worker only needs to PUT objects into its own evidence bucket. It does not need to read other
buckets, list the account, or delete.

```json
{
  "name": "sentinel-evidence-writer",
  "resources": { "bucket": "sentinel-evidence" },
  "permissions": ["object:put"],
  "not_allowed": ["object:get on other buckets", "bucket:list", "bucket:delete", "account:*"]
}
```

## How to check a key is scoped right

- **Does its job:** the key PUTs an object into `sentinel-evidence` → succeeds.
- **Fails outside its scope:** the same key tries to read `payments-backups` or list the account → denied.

If a key can do more than its job, narrow it. Prefer short-lived tokens where the platform offers them, and
rotate on any suspicion. A key in code is already leaked (see the gitleaks hook) — rotate, don't just delete.
