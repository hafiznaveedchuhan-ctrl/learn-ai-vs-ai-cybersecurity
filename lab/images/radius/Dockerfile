# The lab's RADIUS server for 802.1X (step 4). Staff accounts are synthetic and created by you in step 4.
# From step 14 it also carries a Wazuh agent: the routers' syslog lands here (lab/configs/syslog/collector.sh)
# and the agent ships it to Wazuh 5, whose manager has no syslog listener of its own. Baked in: the lab is sealed.
FROM debian:13-slim
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    freeradius freeradius-utils iproute2 isc-dhcp-client rsyslog curl gnupg ca-certificates \
 && curl -fsSL https://packages.wazuh.com/key/GPG-KEY-WAZUH | gpg --dearmor -o /usr/share/keyrings/wazuh.gpg \
 && echo "deb [signed-by=/usr/share/keyrings/wazuh.gpg] https://packages.wazuh.com/production/5.x/apt/ stable main" > /etc/apt/sources.list.d/wazuh.list \
 && apt-get update && WAZUH_MANAGER=placeholder apt-get install -y --no-install-recommends wazuh-agent=5.0.0-1 \
 && rm -rf /var/lib/apt/lists/*
CMD ["sleep", "infinity"]
