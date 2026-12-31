# Valmora HQ patch plan

The list comes from `bash lab/configs/servers/patch-list.sh`, which asks a throwaway copy of each server's image (on the normal network, never the sealed lab) which security updates are waiting (`evidence/updates-*.txt`).

| Order | Server | Waiting | Why this order (from `assets.md`) |
| --- | --- | --- | --- |
| 1 | web | 27 Alpine packages (busybox, apk-tools, brotli and others) | the only server Kali can reach from outside |
| 2 | files | 0 today | holds the shared files; SMB is what attackers try first |
| 3 | dc1 | 0 today | every sign-in depends on it; patch it alone, with a backup first |
| 4 | mail | 0 today | staff only, IMAPS and SMTP inside the lab |
| not now | juice | not checked | deliberately vulnerable; step 15 uses it as it is |

The Debian images were built today, so they have nothing waiting. Run `patch-list.sh` again before each patch window.

## How to patch one server

1. Run `bash lab/configs/servers/patch-list.sh` and read the list for that server.
2. Rebuild its image with the updates (`lab/build-images.sh`), then restart only that server (`lab/up.sh --servers` reapplies the hardening and the files password).
3. Test: `tests/servers-work.sh`, `tests/default-passwords.sh`, `tests/admin-ssh.sh`, and a Lynis run (`apply.sh lynis after`): the score must not fall.
4. Roll back if a test fails: tag the old image before rebuilding (`docker tag valmora/<server>:2027.03 valmora/<server>:before-patch`), and to go back retag it and restart the server.
