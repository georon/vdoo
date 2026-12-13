#!/bin/bash
# Stops the Odoo server that startOdoo.sh started, shows the end of its log, and offers to delete the log.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_FILE="$SCRIPT_DIR/odoo.out.log"
PID_FILE="$SCRIPT_DIR/odoo.pid"
if [ ! -f "$PID_FILE" ]; then
  echo "No odoo.pid in $SCRIPT_DIR: Odoo wasn't started by startOdoo.sh." >&2
  exit 1
fi
kill "$(cat "$PID_FILE")"
rm "$PID_FILE"
sleep 2
[ -f "$LOG_FILE" ] || exit 0
tail -n 10 "$LOG_FILE"
echo "Hit Enter to remove the log, Ctrl+C to keep it."
read -r _
rm "$LOG_FILE"
