#!/bin/bash
# Tests the PostgreSQL connection Odoo will use: the server answers at PGHOST:PGPORT, PGUSER signs in with
# PGPASSWORD, and that user may create databases (Odoo needs to). Exits 0 when every check passes.
# Usage: testPostgres.sh
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
. "$SCRIPT_DIR/_platform.sh"
require_env PGHOST PGPORT PGUSER PGPASSWORD
add_brew_postgres_to_path

say "Testing PostgreSQL at $PGHOST:$PGPORT as $PGUSER"
command -v psql >/dev/null || die "psql isn't installed. Run installPostgres.sh first."
ok "psql found: $(psql --version)"

if command -v pg_isready >/dev/null; then
  pg_isready -q -h "$PGHOST" -p "$PGPORT" || die "No PostgreSQL server is answering at $PGHOST:$PGPORT. Is it running?"
  ok "server is accepting connections"
fi

if ! info="$(psql -X -d postgres -tA -F '|' -c \
  "select current_setting('server_version'), r.rolcreatedb or r.rolsuper from pg_roles r where r.rolname = current_user" 2>&1)"; then
  die "Couldn't sign in as $PGUSER: $info"
fi
ok "signed in as $PGUSER (server version ${info%%|*})"

[ "$PGUSER" = postgres ] && die "Odoo refuses to run as the 'postgres' user. Set PGUSER to another user."
[ "${info#*|}" = t ] || die "$PGUSER can't create databases. Give it CREATEDB, or run installPostgres.sh."
ok "$PGUSER can create databases"
echo
echo "PostgreSQL connection works."
