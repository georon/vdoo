#!/bin/bash
# Installs Odoo 19 or 20 from source: the build libraries its Python packages need, a git checkout of the
# release branch in ODOO_PATH, and a virtualenv in ODOO_VENV with its requirements. Then tests that it runs.
# Usage: installOdoo.sh [19|20] [--dry-run]
#   19|20      the Odoo version; overrides ODOO_VERSION in .env
#   --dry-run  print the commands that change the system instead
# Run installPostgres.sh and installPython.sh first. startOdoo.sh then runs Odoo with ODOO_VENV's Python.
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
. "$SCRIPT_DIR/_platform.sh"
for arg in "$@"; do
  case "$arg" in
    --dry-run) ;;
    *) ODOO_VERSION="$arg" ;;
  esac
done
: "${ODOO_REPO_URL:=https://github.com/odoo/odoo.git}"

# Check every value before changing anything.
require_env ODOO_VERSION ODOO_PATH ODOO_VENV PYTHON_VERSION PGHOST PGPORT PGUSER PGPASSWORD
ODOO_MAJOR="$(normalize_odoo_version "$ODOO_VERSION")" || die "The Odoo version must be 19 or 20 (it is '$ODOO_VERSION')."
BRANCH="$ODOO_MAJOR.0"
python_fits_odoo "$PYTHON_VERSION" "$ODOO_MAJOR" \
  || die "Odoo $ODOO_MAJOR runs on Python $(odoo_python_range "$ODOO_MAJOR" | sed 's/ / to /'), not $PYTHON_VERSION. Change PYTHON_VERSION."
[ "$ODOO_VENV" = "$ODOO_PATH" ] && die "ODOO_VENV must be a different folder from ODOO_PATH."
ok "settings are complete (Odoo $BRANCH in $ODOO_PATH, Python $PYTHON_VERSION, $OS, $PKG)"

PY="$(find_python "$PYTHON_VERSION")" || die "Python $PYTHON_VERSION isn't installed. Run installPython.sh first."
ok "Python $PYTHON_VERSION: $PY"

# An existing checkout is reused only when it is the same Odoo release; anything else is left alone.
CLONE=1
if [ -e "$ODOO_PATH" ]; then
  release="$ODOO_PATH/odoo/release.py"
  [ -f "$release" ] || die "$ODOO_PATH exists and isn't an Odoo checkout. Set ODOO_PATH to a new folder."
  have="$(sed -nE 's/^version_info = \(([0-9]+),.*/\1/p' "$release")"
  [ "$have" = "$ODOO_MAJOR" ] || die "$ODOO_PATH already holds Odoo $have, not $ODOO_MAJOR. Set ODOO_PATH to another folder."
  ok "$ODOO_PATH already holds Odoo $ODOO_MAJOR: keeping it"
  CLONE=0
fi

say "Installing the libraries Odoo's Python packages build against"
case "$PKG" in
  apt) pkg_install git build-essential "python$PYTHON_VERSION-dev" "python$PYTHON_VERSION-venv" libpq-dev postgresql-client \
         libxml2-dev libxslt1-dev libldap2-dev libsasl2-dev libjpeg-dev zlib1g-dev libffi-dev libssl-dev ;;
  dnf) pkg_install git gcc gcc-c++ make "python$PYTHON_VERSION-devel" libpq-devel postgresql \
         libxml2-devel libxslt-devel openldap-devel cyrus-sasl-devel libjpeg-turbo-devel zlib-devel libffi-devel openssl-devel ;;
  brew) pkg_install git pkg-config libpq openldap libxml2 libxslt jpeg-turbo openssl
        add_brew_postgres_to_path
        # python-ldap and psycopg2 compile against these.
        export LDFLAGS="-L$BREW_PREFIX/opt/openldap/lib -L$BREW_PREFIX/opt/openssl/lib -L$BREW_PREFIX/opt/libpq/lib $LDFLAGS"
        export CPPFLAGS="-I$BREW_PREFIX/opt/openldap/include -I$BREW_PREFIX/opt/openssl/include -I$BREW_PREFIX/opt/libpq/include $CPPFLAGS" ;;
esac

if [ "$CLONE" = 1 ]; then
  say "Downloading Odoo $BRANCH into $ODOO_PATH"
  run mkdir -p "$(dirname "$ODOO_PATH")"
  run git clone --depth 1 --branch "$BRANCH" "$ODOO_REPO_URL" "$ODOO_PATH"
fi

say "Installing Odoo's Python packages into $ODOO_VENV"
if [ -x "$ODOO_VENV/bin/python" ]; then
  venv_version="$("$ODOO_VENV/bin/python" -c 'import sys; print("%d.%d" % sys.version_info[:2])')"
  [ "$venv_version" = "$PYTHON_VERSION" ] || die "$ODOO_VENV uses Python $venv_version, not $PYTHON_VERSION. Remove it or set ODOO_VENV elsewhere."
else
  run "$PY" -m venv "$ODOO_VENV"
fi
run "$ODOO_VENV/bin/python" -m pip install --upgrade pip setuptools wheel
run "$ODOO_VENV/bin/python" -m pip install -r "$ODOO_PATH/requirements.txt"

if [ "$DRY_RUN" = 1 ]; then
  echo; echo "Dry run: nothing was changed. Without --dry-run this ends by testing that Odoo $ODOO_MAJOR runs."
  exit 0
fi

say "Testing Odoo"
version="$(cd "$ODOO_PATH" && "$ODOO_VENV/bin/python" odoo-bin --version 2>&1)" || die "Odoo doesn't run: $version"
case "$version" in
  *" $ODOO_MAJOR."*) ok "$version" ;;
  *) die "Expected Odoo $ODOO_MAJOR, got: $version" ;;
esac
"$SCRIPT_DIR/testPostgres.sh" >/dev/null 2>&1 && ok "it can reach PostgreSQL as $PGUSER" \
  || warn "PostgreSQL isn't reachable as $PGUSER yet: run testPostgres.sh to see why."
echo
echo "Odoo $ODOO_MAJOR is installed. Start it with startOdoo.sh (it uses $ODOO_VENV/bin/python)."
echo "Printing PDFs also needs wkhtmltopdf, which this script doesn't install."
