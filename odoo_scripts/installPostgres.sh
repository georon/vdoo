#!/bin/bash
# Installs PostgreSQL POSTGRES_VERSION on this computer (when no server is running yet), starts it, and creates
# or updates the PGUSER login with PGPASSWORD and permission to create databases. Then runs testPostgres.sh.
# Usage: installPostgres.sh [--dry-run]     --dry-run prints the commands that change the system instead.
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
. "$SCRIPT_DIR/_platform.sh"

# Check every value before changing anything.
require_env POSTGRES_VERSION PGHOST PGPORT PGUSER PGPASSWORD
[[ "$POSTGRES_VERSION" =~ ^[0-9]+$ ]] || die "POSTGRES_VERSION must be a major version such as 16 (it is '$POSTGRES_VERSION')."
[[ "$PGPORT" =~ ^[0-9]+$ ]] || die "PGPORT must be a number such as 5432 (it is '$PGPORT')."
[[ "$PGUSER" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || die "PGUSER may hold only letters, digits and _ (it is '$PGUSER')."
[ "$PGUSER" = postgres ] && die "Odoo refuses to run as the 'postgres' user. Set PGUSER to another user."
[ "$PGPASSWORD" = changeme ] && die "PGPASSWORD is still the placeholder from .env.sample. Set a real password in .env."
is_local_host "$PGHOST" || die "PGHOST is $PGHOST: this script installs PostgreSQL on this computer only. Use testPostgres.sh for a remote server."
ok "settings in .env are complete ($OS, $PKG)"

add_brew_postgres_to_path
server_up() { command -v pg_isready >/dev/null && pg_isready -q -h "$PGHOST" -p "$PGPORT"; }

if server_up; then
  say "A PostgreSQL server is already running at $PGHOST:$PGPORT: not installing another"
else
  say "Installing PostgreSQL $POSTGRES_VERSION"
  case "$PKG" in
    apt)
      if ! pkg_available "postgresql-$POSTGRES_VERSION"; then
        # The PostgreSQL project's own apt repository has every supported version.
        pkg_install postgresql-common ca-certificates
        run $SUDO /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
        APT_UPDATED=0
      fi
      pkg_install "postgresql-$POSTGRES_VERSION" "postgresql-client-$POSTGRES_VERSION"
      run $SUDO systemctl enable --now postgresql ;;
    dnf)
      # Use the release's PostgreSQL module stream when there is one (RHEL and its rebuilds).
      run $SUDO dnf -y module enable "postgresql:$POSTGRES_VERSION" 2>/dev/null || true
      pkg_install postgresql-server postgresql
      if [ "$DRY_RUN" = 1 ] || ! $SUDO test -f /var/lib/pgsql/data/PG_VERSION; then
        run $SUDO postgresql-setup --initdb
        # Fedora's defaults sign local TCP users in with ident; Odoo signs in with a password.
        run $SUDO sed -i -E 's/^(host[[:space:]].*[[:space:]])ident$/\1scram-sha-256/' /var/lib/pgsql/data/pg_hba.conf
      fi
      run $SUDO systemctl enable --now postgresql ;;
    brew)
      pkg_install "postgresql@$POSTGRES_VERSION"
      run brew services start "postgresql@$POSTGRES_VERSION"
      add_brew_postgres_to_path ;;
  esac

  if [ "$DRY_RUN" = 0 ]; then
    say "Waiting for the server at $PGHOST:$PGPORT"
    for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do server_up && break; sleep 2; done
    server_up || die "PostgreSQL is installed but nothing answers at $PGHOST:$PGPORT. Check PGPORT and the server's log."
    ok "server is up"
  fi
fi

say "Creating or updating the $PGUSER login"
# Run as PostgreSQL's administrator: the postgres system user on Linux, your own user with Homebrew.
# The password goes in on stdin, so it never shows up in the process list.
admin_psql() {
  if [ "$OS" = linux ]; then
    sudo -u postgres env -u PGUSER -u PGPASSWORD -u PGHOST psql -X -q -v ON_ERROR_STOP=1 -p "$PGPORT" -d postgres "$@"
  else
    env -u PGUSER -u PGPASSWORD psql -X -q -v ON_ERROR_STOP=1 -h "$PGHOST" -p "$PGPORT" -d postgres "$@"
  fi
}
if [ "$DRY_RUN" = 1 ]; then
  printf '  [dry-run] as the PostgreSQL administrator: CREATE ROLE (or ALTER ROLE) "%s" LOGIN CREATEDB PASSWORD ****\n' "$PGUSER"
else
  exists="$(admin_psql -tA -c "select 1 from pg_roles where rolname = '$PGUSER'")" || die "Couldn't connect as the PostgreSQL administrator."
  verb=CREATE; [ "$exists" = 1 ] && verb=ALTER
  escaped="${PGPASSWORD//\'/\'\'}"
  printf '%s ROLE "%s" WITH LOGIN CREATEDB PASSWORD '"'"'%s'"'"';\n' "$verb" "$PGUSER" "$escaped" | admin_psql \
    || die "Couldn't $verb the $PGUSER login."
  ok "$PGUSER can sign in and create databases"
fi

if [ "$DRY_RUN" = 1 ]; then
  echo; echo "Dry run: nothing was changed. Without --dry-run this ends by running testPostgres.sh."
else
  "$SCRIPT_DIR/testPostgres.sh"
fi
