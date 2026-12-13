#!/bin/bash
# Upgrades a module in the local Odoo database, then exits. Usage: updateOdooModule.sh <module_name>
# Output goes to the screen and to odoo.out.log next to this script.
set -o pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
require_env PGUSER PGPASSWORD
if [ -z "$1" ]; then
  echo "Usage: $0 <module_name>" >&2
  exit 2
fi
cd "$ODOO_PATH" || exit 1
"$ODOO_PYTHON" odoo-bin --addons-path="${ODOO_MODULE_ADDONS_PATH:-myaddons}" -d "$ODOO_DB" -u "$1" --stop-after-init --no-http 2>&1 | tee "$LOG_FILE"
