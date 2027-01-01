# Valmora threat model (step 14)

Valmora is a made-up bank with a head office, four branches, internet banking on `web`, staff mail, a directory (`dc1`) and file shares (`files`). Everything here is the lab; nothing is a real system.

## The two chains

| Attacker (kill chain) | What it looks like at Valmora | Defender | What we have now |
| --- | --- | --- | --- |
| **Recon** | Scan the internet-facing web server and, once inside, the server VLAN (T1046); collect staff names and email formats (T1589) | **Prevent** | Firewall default-deny and only needed ports (step 13), no guest access, no default passwords |
| **Get in** | Password spraying / credential stuffing against customer and staff logins (T1110.003, T1110.004); phishing a staff member (T1566); exploiting the public web app (T1190) | **Detect** | Wazuh agents on every server and desktop, router syslog, Suricata on hq-rtr, auditd, FIM on /var/log, Sentinel reading findings all night through the bridge |
| **Stay in** | Valid stolen accounts (T1078), new local account (T1136), SSH key left behind (T1098.004), scheduled task (T1053) | **Respond** | Sentinel opens a case and explains it; a person approves any action (two-person rule, step 11) |
| **Steal** | Move money through customer accounts (T1657), copy customer data from shares or the directory (T1005, T1039), send it out (T1041); or stop the bank (T1486, T1489) and hide tracks (T1070) | | |

## Attack trees

Each leaf has its ATT&CK technique. A branch is blocked where a defence sits on it.

### 1. Steal money from customer accounts

```
Steal money from customer accounts
├── Log in as the customer
│   ├── Credential stuffing with leaked passwords, thousands of IPs ............ T1110.004
│   ├── Password spraying common passwords ...................................... T1110.003
│   ├── Phish the customer for password and one-time code ....................... T1566.002, T1111
│   └── SIM swap / OTP interception ............................................. T1111
├── Act as staff who can move money
│   ├── Phish a staff member, reuse the login ................................... T1566.001, T1078
│   ├── Brute-force a staff or admin login ....................................... T1110.001
│   └── Insider approves their own transfer ...................................... T1078 (two-person rule blocks)
└── Change the bank's systems
    ├── Exploit the internet banking app ......................................... T1190
    └── Change payee details in a back-office tool ................................ T1565.001
```

### 2. Read customers' data

```
Read customers' data
├── Through the public web app (injection, broken access control) ............... T1190
├── From inside
│   ├── Scan and find the file server ............................................ T1046
│   ├── Read open shares ......................................................... T1039 (guest off, step 13)
│   ├── Query the directory anonymously ........................................... T1087.002 (anonymous LDAP: F-13-03, open)
│   └── Use a stolen staff account ................................................ T1078
└── Send it out
    ├── Over the command channel .................................................. T1041
    └── By mail ................................................................... T1048.003
```

### 3. Stop the bank

```
Stop the bank
├── Ransomware on servers and desktops ............................................ T1486
├── Stop services (web, mail, directory) .......................................... T1489
├── Flood the internet banking site ............................................... T1498, T1499
├── Break the network (routing, DHCP, DNS) ........................................ T1498, T1489
└── Delete logs and backups so nobody can see or recover .......................... T1070.002, T1490
```

## Top ten risks (unranked here; the order and the first three are my design call in NOTES.md)

| Risk | ATT&CK | Where at Valmora |
| --- | --- | --- |
| Credential stuffing and password spraying on customer login | T1110.004, T1110.003 | web |
| Phishing of staff | T1566 | mail, desktops |
| Weak spot in the public web app | T1190 | web |
| Stolen valid accounts used quietly | T1078 | dc1, every server |
| Brute force on admin SSH | T1110.001 | servers (key + 2FA since step 13) |
| Anonymous directory queries | T1087.002 | dc1 (F-13-03) |
| Data copied from file shares | T1039 | files |
| Logs deleted to hide an attack | T1070.002 | every server |
| Ransomware | T1486 | servers, desktops |
| Network scan and service discovery | T1046 | server VLAN |

## The three I fix first

From my design call (NOTES.md, Decisions): credential stuffing on customer login (T1110), staff phishing (T1566) and the public web app (T1190). They are the cheapest for an attacker and lead straight to money or customer data.
