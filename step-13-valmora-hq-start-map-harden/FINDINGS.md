# Step 13 findings

## F-13-01: Default password on the file server's admin account

- Severity: High (anyone on the network could read and change Valmora's shared files)
- Found: tried each service's documented defaults against the lab only; `admin` / `admin` worked on files' SMB (`evidence/f-13-01-test-before.txt`)
- Attack: from Kali, `smbclient -L //10.66.0.41 -U admin%admin` listed the shares and `smbclient //10.66.0.41/shared -U admin%admin -c ls` read them; with no password at all, unknown names were mapped to guest (`evidence/f-13-01-attack.txt`)
- Fix: a generated 28-character password in `lab/secrets/files-admin.pw`, piped in by `bash lab/configs/servers/apply.sh fix-default` (`files-admin.sh`); the image no longer resets the default after a restart, and `lab/up.sh` reapplies the fix after a rebuild. Guest mapping turned off (`harden.sh`)
- Test: `tests/default-passwords.sh`, from hq-admin: failed before the fix, passes after (`evidence/f-13-01-test-before.txt`, `evidence/f-13-01-test-after.txt`). A port it can't reach counts as a failure, not a pass
- Detection: `detections/default-user-login.yml` (Sigma: Samba, sshd and Dovecot sign-ins with admin, administrator, root, guest, test or user), `tests/default-user-rule.sh`; fired 23 times on the replayed attempts, never on vadmin (`evidence/f-13-01-alert.json`)
- Status: Closed

## F-13-02: Guest access and services no one asked for

- Severity: Medium
- Found: the scan (`evidence/servers.xml`) and `smb.conf`: files answered on NetBIOS 139 and let unknown names in as guest; mail offered plain-text IMAP on 143; nginx printed its version
- Attack: `smbclient -L //10.66.0.41 -N` listed the shares with no account (`evidence/f-13-01-attack.txt`)
- Fix: `lab/configs/servers/harden.sh`: host firewall default deny with each server's own ports (`ports.conf`), files on 445 only with no guest, SMB2+ and signing, mail on 993 only, `server_tokens off`
- Test: `tests/default-passwords.sh` (guest refused), the after scan (`evidence/servers-after-hardening.xml`), `tests/servers-work.sh` (the real jobs still work)
- Detection: the same rule catches guest sign-ins; the firewall logs every dropped packet with the prefix `valmora-fw-drop`
- Status: Closed

## F-13-03: Anonymous LDAP bind and the directory's provisioning password

- Severity: Medium
- Found: the scan shows "Anonymous bind OK" on dc1's LDAP ports; the directory's Administrator password is the one written in `lab/images/dc1/start.sh`
- Status: Open: the directory is hardened in step 17 (by 2027-01-20)
