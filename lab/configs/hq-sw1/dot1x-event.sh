#!/bin/sh
# Called by hostapd_cli for each 802.1X event: $1 = port, $2 = event, $3 = the device's MAC address.
# A device that signs in is let through on its own port only; one that signs off or is refused is shut out again.
port="$1"; event="$2"; mac="$3"
case "$event" in
  AP-STA-CONNECTED)
    nft add element bridge dot1x authorized "{ $port . $mac }" 2>/dev/null
    logger -t dot1x "$port: $mac signed in, port open for it" ;;
  AP-STA-DISCONNECTED|CTRL-EVENT-EAP-FAILURE)
    nft delete element bridge dot1x authorized "{ $port . $mac }" 2>/dev/null
    logger -t dot1x "$port: $mac signed off or was refused, blocked" ;;
esac
exit 0
