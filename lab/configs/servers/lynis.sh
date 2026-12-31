#!/bin/sh
# Runs a Lynis audit inside one server and prints its report; apply.sh saves it to the step's evidence/.
# Run by apply.sh (lynis before|after) inside each server.
lynis audit system --quick --no-colors --quiet --report-file /tmp/lynis-report.dat --log-file /tmp/lynis.log >/dev/null 2>&1 || true
cat /tmp/lynis-report.dat
