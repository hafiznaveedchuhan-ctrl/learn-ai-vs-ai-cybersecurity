# Valmora HQ servers: asset list

Started with `lab/up.sh --servers`. Services from the Kali scan (`evidence/servers.xml`, before hardening) and after it (`evidence/servers-after-hardening.xml`). Owners are made-up Valmora staff.

| Name | Address | Zone | Purpose | Owner | Services before | After hardening |
| --- | --- | --- | --- | --- | --- | --- |
| dc1 | 10.66.0.40 | servers (VLAN 20) | Samba directory (valmora.lab): sign-in, DNS, Kerberos | Farah Qureshi (IT lead) | 53 DNS, 88 Kerberos, 135 RPC, 139 NetBIOS, 389/636 LDAP, 445 SMB, 464 kpasswd, 3268/3269 global catalog | the same from staff zones (a directory needs them); SSH 22 only from the management zone; anonymous LDAP bind still allowed (F-13-03, step 17) |
| files | 10.66.0.41 (+10.66.0.45) | servers | Samba file shares | Omar Siddiqui (IT) | 139 NetBIOS **(not asked for)**, 445 SMB, guest access **(not asked for)**, admin/admin | 445 only, no guest, SMB2+ with signing; SSH 22 only from management |
| web | 10.66.0.42 | servers | made-up internet banking front page (nginx) | Hina Baig (digital) | 80 HTTP, nginx version in headers **(not needed)** | 80, no version shown |
| mail | 10.66.0.43 | servers | lab mail for made-up staff (Postfix, Dovecot) | Omar Siddiqui (IT) | 25 SMTP, 143 IMAP plain text **(not asked for)**, 993 IMAPS | 25 and 993 only; SSH 22 only from management |
| juice | 10.66.0.44 | servers | OWASP Juice Shop, deliberately insecure practice app | Bilal Ahmed (security) | 3000 HTTP | unchanged: step 15 attacks it |
| hq-admin | 10.66.0.170 | management (VLAN 60) | admin desktop; holds the admin SSH key | Farah Qureshi | none | none |
| kali | 203.0.113.40 | outside (internet) | the attacker machine; attack tools run only here | Bilal Ahmed (security) | none | none |
| hq-rtr, hq-rtr2 | 10.66.0.33 (servers gateway) | all HQ zones | HQ routers, VRRP, DHCP, NTP | Farah Qureshi | SSH (step 1) | unchanged |

**Marked (no one asked for them):** NetBIOS 139 and guest access on files, plain IMAP 143 on mail, nginx's version banner. All closed. Anonymous LDAP on dc1 is open until step 17.
