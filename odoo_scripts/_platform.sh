#!/bin/bash
# Sourced by the install scripts after _env.sh: works out the platform and package manager, and runs commands
# (printing them instead with --dry-run). Supports Debian/Ubuntu (apt), Fedora/RHEL (dnf) and macOS (Homebrew).
# Works with the bash 3.2 that macOS ships.

DRY_RUN=0
for arg in "$@"; do [ "$arg" = "--dry-run" ] && DRY_RUN=1; done

say()  { printf '\n==> %s\n' "$*"; }
ok()   { printf '  ok   %s\n' "$*"; }
warn() { printf '  warn %s\n' "$*" >&2; }
die()  { printf 'Error: %s\n' "$*" >&2; exit 1; }

# run CMD...: runs a command, or only prints it with --dry-run.
run() {
  if [ "$DRY_RUN" = 1 ]; then printf '  [dry-run] %s\n' "$*"; else "$@"; fi
}

case "$(uname -s)" in
  Darwin) OS=mac; PKG=brew ;;
  Linux)
    OS=linux
    [ -r /etc/os-release ] || die "Can't tell which Linux this is: /etc/os-release is missing."
    DISTRO="$(. /etc/os-release; echo "$ID $ID_LIKE")"
    case " $DISTRO " in
      *" debian "*|*" ubuntu "*) PKG=apt ;;
      *" fedora "*|*" rhel "*|*" centos "*) PKG=dnf ;;
      *) die "This Linux ($DISTRO) isn't supported. Supported: Debian/Ubuntu (apt), Fedora/RHEL (dnf)." ;;
    esac ;;
  *) die "$(uname -s) isn't supported. Supported: Linux and macOS." ;;
esac

# Root commands: sudo on Linux (unless already root); Homebrew must not run as root.
if [ "$OS" = linux ] && [ "$(id -u)" != 0 ]; then
  command -v sudo >/dev/null || die "sudo is needed to install packages."
  SUDO=sudo
else
  SUDO=
fi

if [ "$PKG" = brew ]; then
  command -v brew >/dev/null || die "Homebrew is needed on macOS. Install it from https://brew.sh, then run this again."
  BREW_PREFIX="$(brew --prefix)"
fi

APT_UPDATED=0
# pkg_install PACKAGE...: installs packages with the platform's package manager.
pkg_install() {
  case "$PKG" in
    apt)
      if [ "$APT_UPDATED" = 0 ]; then run $SUDO apt-get update; APT_UPDATED=1; fi
      run $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y "$@" ;;
    dnf) run $SUDO dnf install -y "$@" ;;
    brew) run brew install "$@" ;;
  esac
}

# pkg_available PACKAGE: true when the package manager can install it.
pkg_available() {
  case "$PKG" in
    apt) apt-cache show "$1" >/dev/null 2>&1 ;;
    dnf) dnf -q list --available "$1" >/dev/null 2>&1 || rpm -q "$1" >/dev/null 2>&1 ;;
    brew) brew info "$1" >/dev/null 2>&1 ;;
  esac
}

# Python versions each Odoo release runs on (odoo/release.py MIN_PY_VERSION / MAX_PY_VERSION).
odoo_python_range() {
  case "$1" in
    19) echo "3.10 3.14" ;;
    20) echo "3.12 3.14" ;;
    *) return 1 ;;
  esac
}

# normalize_odoo_version VALUE: 19, 19.0 -> 19. Fails on anything but 19 or 20.
normalize_odoo_version() {
  case "$1" in
    19|19.0) echo 19 ;;
    20|20.0) echo 20 ;;
    *) return 1 ;;
  esac
}

# py_minor 3.12 -> 12
py_minor() { echo "${1#*.}"; }

# python_fits_odoo PYTHON_VERSION ODOO_VERSION: true when Odoo supports that Python.
python_fits_odoo() {
  local range lo hi
  range="$(odoo_python_range "$2")" || return 1
  lo="${range% *}"; hi="${range#* }"
  [ "${1%%.*}" = 3 ] && [ "$(py_minor "$1")" -ge "$(py_minor "$lo")" ] && [ "$(py_minor "$1")" -le "$(py_minor "$hi")" ]
}

# find_python VERSION: prints the path of that Python's executable, if installed.
find_python() {
  local candidate
  for candidate in "python$1" ${BREW_PREFIX:+"$BREW_PREFIX/opt/python@$1/bin/python$1"}; do
    if command -v "$candidate" >/dev/null 2>&1; then command -v "$candidate"; return 0; fi
  done
  return 1
}

# On macOS, put Homebrew's PostgreSQL tools (psql, pg_isready, pg_config) on PATH.
add_brew_postgres_to_path() {
  [ "$PKG" = brew ] || return 0
  local dir
  for dir in "$BREW_PREFIX/opt/postgresql@${POSTGRES_VERSION:-16}/bin" "$BREW_PREFIX/opt/libpq/bin"; do
    [ -d "$dir" ] && PATH="$dir:$PATH"
  done
  export PATH
}

is_local_host() {
  case "$1" in localhost|127.0.0.1|::1|/*) return 0 ;; *) return 1 ;; esac
}
