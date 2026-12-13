#!/bin/bash
# Sourced by the other scripts: loads the repo's .env, then .env.local (which overrides it), and gives them
# require_env to check the settings they need. Secrets live only in those git-ignored files; see .env.sample.
# Works with the bash 3.2 that macOS ships.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(dirname "$SCRIPT_DIR")"
set -a
[ -f "$REPO_DIR/.env" ] && . "$REPO_DIR/.env"
[ -f "$REPO_DIR/.env.local" ] && . "$REPO_DIR/.env.local"
set +a

expand_home() { local p="$1"; printf '%s' "${p/#\~/$HOME}"; }

: "${ODOO_PATH:=$HOME/projects/odoo}"
ODOO_PATH="$(expand_home "$ODOO_PATH")"
[ -n "$ODOO_VENV" ] && ODOO_VENV="$(expand_home "$ODOO_VENV")"
: "${ODOO_DB:=odoo}"
: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
export PGHOST PGPORT

# The Python that runs Odoo: the virtualenv's from installOdoo.sh when there is one, otherwise python3.
if [ -n "$ODOO_VENV" ] && [ -x "$ODOO_VENV/bin/python" ]; then ODOO_PYTHON="$ODOO_VENV/bin/python"; else ODOO_PYTHON=python3; fi

LOG_FILE="$SCRIPT_DIR/odoo.out.log"
PID_FILE="$SCRIPT_DIR/odoo.pid"

# require_env NAME...: stops with one message naming every setting that is empty or missing.
require_env() {
  local name missing=""
  for name in "$@"; do
    [ -z "${!name}" ] && missing="$missing $name"
  done
  if [ -n "$missing" ]; then
    echo "Missing from .env:$missing" >&2
    echo "Add them to $REPO_DIR/.env (see .env.sample for each one), then run this again." >&2
    exit 1
  fi
  export "$@"
}
