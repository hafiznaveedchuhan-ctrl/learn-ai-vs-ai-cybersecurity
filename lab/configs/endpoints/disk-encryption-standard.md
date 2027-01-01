# Valmora full-disk-encryption standard — staff laptops (step 20)

Lab containers have no disk of their own, so this is the written standard for real staff laptops, checked
on your own computer (read-only) and recorded in NOTES.md.

## The standard

- **Windows:** BitLocker on the OS drive and any fixed data drive, AES-256 (XTS-AES), TPM-backed, PIN or
  password at boot. Verify: `manage-bde -status` (read-only).
- **macOS:** FileVault on, AES-256. Verify: `fdesetup status` (read-only).
- **Linux (if issued):** LUKS2 on the root volume, AES-256.
- **Recovery keys:** escrowed with IT (MDM or a key vault), never left with the user or on the device.
- **New laptops:** encrypted before first use; a laptop is not issued until its disk shows encrypted.
- **Lost/stolen:** report at once; IT revokes access and, where possible, remote-wipes.

## What it protects — and what it doesn't

- **Protects:** a powered-off, lost or stolen laptop, and a disk pulled and imaged on another machine — the
  data is unreadable without the key.
- **Does NOT protect:** a running, unlocked machine (the OS has already decrypted the disk), malware running
  as the logged-in user, or a weak login password. Disk encryption is one layer; endpoint detection,
  allowlisting and screen-lock cover the rest.

## My own computer (record in NOTES.md, change nothing)

- macOS: `fdesetup status`  → result: ___
- Windows: `manage-bde -status`  → result: ___
