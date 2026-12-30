# Valmora Bank: branch Wi-Fi design

A typical branch (for example br17, `10.66.17.0/24`) with lightweight access points (APs) controlled by one
wireless LAN controller (WLC) at HQ. The zones, VLAN numbers and subnets are the ones from step 2 and step 3.

## 1. The parts

| Part | Where | Address | Note |
|---|---|---|---|
| WLC (for example a Catalyst 9800) | HQ, servers zone | `10.66.0.45` (VLAN 20) | One controller for all branches; a second one later for redundancy |
| RADIUS (FreeRADIUS) | HQ, management zone | `10.66.0.171` (VLAN 60) | The same server as the wired 802.1X in step 4 |
| AP-1, AP-2 (lightweight, local or FlexConnect) | branch ceiling, staff area and customer hall | branch mgmt zone `10.66.N.160/27` (VLAN 60) | Get their address by DHCP, find the WLC by DHCP option 43 |
| AP-3 (monitor mode) | branch, central | branch mgmt zone (VLAN 60) | Serves no clients; only listens for rogue APs and attacks |
| Access switch | branch | VLAN 60 address | AP ports are trunks: native VLAN 60 (AP's own traffic), tagged 10, 40, 50 |

The APs talk to the WLC over **CAPWAP**: UDP 5246 (control, always encrypted with DTLS) and UDP 5247 (data).
The branch router allows only these two ports from the branch VLAN 60 to the WLC address.

## 2. One WLAN per zone

Only the zones whose users move around get a WLAN. ATMs, servers and the management network stay on cable.

| WLAN (SSID) | Zone | VLAN | Subnet at branch N | Security | Switching |
|---|---|---|---|---|---|
| `Valmora-Staff` | staff | 10 | `10.66.N.0/27` | WPA3-Enterprise (802.1X, PEAP-MSCHAPv2 against `10.66.0.171`, 192-bit mode off), PMF required | FlexConnect **local**: staff traffic goes straight into VLAN 10 at the branch |
| `Valmora-Voice` | voice | 50 | `10.66.N.128/27` | WPA3-Enterprise (802.1X, same RADIUS), PMF required, WMM voice priority | FlexConnect **local** |
| `Valmora-Guest` | guest | 40 | `10.66.N.96/27` | WPA3-Personal (SAE), passphrase changed monthly, PMF required, **client isolation** (peer-to-peer blocking) on | **Central**: tunnelled over CAPWAP to the WLC at HQ, then to the guest internet exit with its web filter |
| (none) | atm | 30 | | | ATMs stay wired, with port security |
| (none) | servers | 20 | | | |
| (none) | mgmt | 60 | | | AP management uses VLAN 60 on the cable, never a WLAN |

Why the switching is split:

- Staff and voice are **local**: if the line to HQ fails, staff at the branch can still print and call
  inside the branch (FlexConnect standalone mode keeps the WLANs up and caches the 802.1X sign-ins it has seen).
- Guest is **central**: guest traffic never touches the branch LAN and always passes the HQ web filter.
  If the HQ line fails, guests lose Wi-Fi, which the bank accepts.

## 3. AP modes

| AP | Mode | Job |
|---|---|---|
| AP-1 (staff area) | FlexConnect | Serves `Valmora-Staff` and `Valmora-Voice` |
| AP-2 (customer hall) | FlexConnect | Serves `Valmora-Guest` (central) and the staff WLANs for tellers |
| AP-3 | Monitor | No clients. Scans all channels for rogue APs, copies of `Valmora-*` names (evil twins), deauthentication floods |

At HQ the APs run in **local** mode (all traffic through the WLC, which sits in the same building).

## 4. Channels and power

**2.4 GHz**: only channels **1, 6 and 11**, 20 MHz wide, so neighbouring APs never overlap.
AP-1 on 1, AP-2 on 6, AP-3 listens on all. Minimum data rate raised to 12 Mbps, so old slow clients don't eat the air time.

**5 GHz**: 20 or 40 MHz channels, non-DFS first so a radar event can't force a channel change during banking hours:

| AP | 5 GHz channel | Width |
|---|---|---|
| AP-1 | 36 | 40 MHz (36+40) |
| AP-2 | 149 | 40 MHz (149+153) |
| next branch AP | 44 (44+48), then 157 (157+161) | |

Transmit power is set by the WLC's radio resource management (RRM), with a cap so the signal ends near the
branch walls (target about -67 dBm at the edge for voice). The country code on the WLC must match the branch's
country, because the allowed channels and power differ by country.

## 5. Roaming

- **Within the branch** (AP-1 to AP-2): the client decides when to move. 802.11k (neighbour list) tells it
  which APs are near, 802.11v lets the WLC suggest a better AP.
- **Fast roaming for staff and voice**: 802.11r (Fast Transition) on `Valmora-Staff` and `Valmora-Voice`, so
  the client doesn't do the full 802.1X sign-in again at every AP. A call survives the move (under 50 ms).
  Older clients that don't support 802.11r use the PMK cache (OKC) instead.
- **Guest**: no 802.11r (SAE re-joins are short enough; guests roam rarely).
- The client keeps its IP address while roaming because every AP in the branch puts the WLAN into the same VLAN.

## 6. Security notes

- Same RADIUS as wired 802.1X: one place to remove a staff member's access.
- A staff device that fails 802.1X gets no WLAN at all (same rule as the design call for the wired ports).
- Guest isolation: guests can't reach each other, and the guest VLAN has no route to staff, ATM, servers or mgmt (step 6 ACLs).
- PMF (802.11w) on every WLAN stops forged deauthentication frames.
- WPS off, no WEP or WPA2-TKIP anywhere, no hidden SSIDs (hiding gives no security and slows roaming).

## 7. My zone check

<!-- Each WLAN against the step 3 zones, checked by me with AI closed. -->

| WLAN | Zone it should be in | VLAN in this design | Right? | What I would change |
|---|---|---|---|---|
| `Valmora-Staff` | | | | |
| `Valmora-Voice` | | | | |
| `Valmora-Guest` | | | | |
