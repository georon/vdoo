#!/bin/bash
# Installs Python PYTHON_VERSION (with venv, pip and headers, which Odoo's packages need to build), then tests
# that it runs and can make a virtualenv. Checks first that the Odoo version you chose supports that Python.
# Usage: installPython.sh [--check] [--dry-run]
#   --check    only test the installed Python; install nothing
#   --dry-run  print the commands that change the system instead
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
. "$SCRIPT_DIR/_platform.sh"
CHECK_ONLY=0
for arg in "$@"; do [ "$arg" = "--check" ] && CHECK_ONLY=1; done

# Check every value before changing anything.
require_env PYTHON_VERSION ODOO_VERSION
[[ "$PYTHON_VERSION" =~ ^3\.[0-9]+$ ]] || die "PYTHON_VERSION must look like 3.12 (it is '$PYTHON_VERSION')."
ODOO_MAJOR="$(normalize_odoo_version "$ODOO_VERSION")" || die "ODOO_VERSION must be 19 or 20 (it is '$ODOO_VERSION')."
python_fits_odoo "$PYTHON_VERSION" "$ODOO_MAJOR" \
  || die "Odoo $ODOO_MAJOR runs on Python $(odoo_python_range "$ODOO_MAJOR" | sed 's/ / to /'), not $PYTHON_VERSION. Change PYTHON_VERSION."
ok "settings in .env are complete (Python $PYTHON_VERSION for Odoo $ODOO_MAJOR, $OS, $PKG)"

if [ "$CHECK_ONLY" = 0 ]; then
  say "Installing Python $PYTHON_VERSION"
  case "$PKG" in
    apt)
      pkg_available "python$PYTHON_VERSION" || die "apt has no python$PYTHON_VERSION on this release. Pick a version it has \
(e.g. the one python3 --version shows) or, on Ubuntu, add the deadsnakes PPA first."
      pkg_install "python$PYTHON_VERSION" "python$PYTHON_VERSION-venv" "python$PYTHON_VERSION-dev" ;;
    dnf)
      pkg_available "python$PYTHON_VERSION" || die "dnf has no python$PYTHON_VERSION on this release. Pick a version it has."
      pkg_install "python$PYTHON_VERSION" "python$PYTHON_VERSION-devel" ;;
    brew)
      pkg_install "python@$PYTHON_VERSION" ;;
  esac
  if [ "$DRY_RUN" = 1 ]; then
    echo; echo "Dry run: nothing was installed. Without --dry-run this ends by testing Python $PYTHON_VERSION."
    exit 0
  fi
fi

say "Testing Python $PYTHON_VERSION"
PY="$(find_python "$PYTHON_VERSION")" || die "python$PYTHON_VERSION isn't installed (or isn't on PATH). Run installPython.sh."
[ -x "$PY" ] || die "$PY isn't executable."
version="$("$PY" -c 'import sys; print("%d.%d" % sys.version_info[:2])')" || die "$PY doesn't run."
[ "$version" = "$PYTHON_VERSION" ] || die "$PY is Python $version, not $PYTHON_VERSION."
ok "$PY runs ($("$PY" --version 2>&1))"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
"$PY" -m venv "$tmp/venv" >/dev/null 2>&1 || die "$PY can't create a virtualenv. Install its venv package (python$PYTHON_VERSION-venv on apt)."
"$tmp/venv/bin/python" -m pip --version >/dev/null 2>&1 || die "pip doesn't work in a virtualenv made by $PY."
ok "it makes virtualenvs with pip"
echo
echo "Python $PYTHON_VERSION is ready for Odoo $ODOO_MAJOR."
