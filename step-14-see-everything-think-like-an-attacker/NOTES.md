# Step 14 notes: See Everything, Then Think Like an Attacker

Lab: lab/up.sh --soc --with ids · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___
Defence video: ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | Which three risks do you fix first, and why those? (design call) | 1: credential stuffing on customer login (T1110). 2: staff phishing (T1566). 3: weak spot in the public web app (T1190). 4: log deletion (T1070). 5: ransomware, bank stopped (T1486). 6: insider misuse (T1078) | Me | 1, 2 and 3. Brute force tries many passwords at once, and if sign-in passwords aren't protected an attacker gets in easily; a scanner also finds users and weak spots quickly. These three are the cheapest for an attacker and lead straight to money or customer data. | ___ |

## What I did and how to repeat it

- **Sources to Wazuh:** `lab/up.sh --servers --soc --with ids`, then `bash lab/soc/connect.sh`: a Wazuh agent on dc1, files, mail and every staff desktop, enrolled with a one-use token the manager pipes straight in (never written down); auditd on the servers (`lab/configs/soc/valmora.rules`); live FIM on `/var/log` (`lab/configs/soc/agent-extra.xml`); router syslog through the collector on radius (radius image now carries an agent: rebuild with `lab/build-images.sh`); web's nginx logs by syslog. Suricata's alerts and Wazuh's Suricata rules: `lab/tools/ids/up.sh` (hq-ids agent).
- **My rules (Wazuh 5, Sigma in the content manager):** `bash lab/soc/rules.sh` loads `detections/wazuh/`: `recon-scan-t1046.json` (scan labelled reconnaissance, T1046), `log-deleted-t1070.json` (FIM: a file under /var/log deleted, T1070.002), `log-cleared-t1070.json` (auditd key log_tamper: a log emptied or changed by anything but the log daemons).
- **Lab bridge (`lab/bridge/`, Go, standard library only):** reads new findings from the indexer (`wazuh-findings-v5*`) as the read-only user `bridge-reader`, decodes each strictly and refuses what doesn't fit, signs the exact bytes (HMAC-SHA256, `v1\n<ts>\n<id>\n<body>`), sends over one outbound HTTPS connection to `/ingest`, keeps at most 1,000 findings while Sentinel is away, retries with growing waits (1 s to 5 min), remembers sent ids so none goes twice as new. No port, no actions. Start: `bash lab/bridge/run.sh https://<sentinel>/ingest` (container `valmora-bridge`, static program on `scratch`, `golang:1.27.5` pinned; `lab/down.sh` stops it).
- **Sentinel side:** `/ingest` checks the bridge signature (`sentinel/src/ingest/bridge.ts`, secret `BRIDGE_SIGNING_KEY`, 300 s window) and takes Wazuh 5 rule UUIDs. Both languages test the same `lab/bridge/testdata/signing.json`.
- **Threat model:** `threat-model.md` (two chains, three attack trees with ATT&CK ids, ten risks, my three first).

## Tests

- Bridge: `go vet` clean, 11 Go tests pass with `-race` (signing examples, hostile findings, retry without duplicates, bounded queue, no redirects, unknown CA refused, indexer to Sentinel, no listener): `evidence/bridge-go-tests.txt`. `govulncheck ./...`: run on the laptop (vuln.go.dev is blocked in my cloud copy).
- Sentinel: 207 tests pass, cross-tenant suite included, typecheck and architecture check pass: `evidence/sentinel-tests.txt`.
- Live lab (laptop): `bash tests/scan-to-case.sh` (scan to Sentinel within 5 min), `bash tests/log-delete-alert.sh`, `bash tests/bridge-no-inbound.sh` (no port, nothing listening, Kali has no internet).
