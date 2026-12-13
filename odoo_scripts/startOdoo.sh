#!/bin/bash
# Starts the local Odoo server in the background. Log: odoo.out.log, PID: odoo.pid (both next to this script).
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
require_env PGUSER PGPASSWORD
if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "Odoo is already running (PID $(cat "$PID_FILE")). Run stopOdoo.sh first." >&2
  exit 1
fi
cd "$ODOO_PATH" || exit 1
"$ODOO_PYTHON" odoo-bin --addons-path="${ODOO_ADDONS_PATH:-addons,myaddons}" -d "$ODOO_DB" > "$LOG_FILE" 2>&1 &
echo $! > "$PID_FILE"
echo "Odoo started (PID $!, database $ODOO_DB). Log: $LOG_FILE"
