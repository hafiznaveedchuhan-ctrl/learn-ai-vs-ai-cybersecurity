#!/usr/bin/env bash
# Step 14 testing targets: nothing can connect into the bridge, and Kali still can't reach the internet.
set -uo pipefail
fail=0
docker ps --format '{{.Names}}' | grep -qx valmora-bridge || { echo "FAIL: valmora-bridge is not running (lab/bridge/run.sh)"; exit 1; }
p=$(docker port valmora-bridge)
[ -z "$p" ] && echo "PASS: no port published" || { echo "FAIL: published ports: $p"; fail=1; }
pid=$(docker inspect -f '{{.State.Pid}}' valmora-bridge)
l=$(docker run --rm --privileged --pid host --network none valmora/desktop:2027.03 nsenter -t "$pid" -n ss -Hltnu)
[ -z "$l" ] && echo "PASS: nothing listening inside the bridge (ss -ltnu is empty)" || { echo "FAIL: listening: $l"; fail=1; }
ip=$(docker inspect -f '{{(index .NetworkSettings.Networks "valmora-soc").IPAddress}}' valmora-bridge)
out=$(docker exec valmora-wazuh-manager sh -c "for port in 22 80 443 1514 8080 9200; do timeout 3 bash -c \"</dev/tcp/$ip/\$port\" 2>/dev/null && echo open:\$port; done" || true)
[ -z "$out" ] && echo "PASS: from the SOC network every port on the bridge ($ip) is closed" || { echo "FAIL: $out"; fail=1; }
if docker exec clab-valmora-kali timeout 5 curl -s -o /dev/null https://example.com 2>/dev/null; then
  echo "FAIL: Kali reached the internet"; fail=1
else
  echo "PASS: Kali can't reach the internet"
fi
exit $fail
