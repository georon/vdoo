# odoo_scripts

Scripts that set up and run a local Odoo for vdoo on Linux (Debian/Ubuntu with apt, Fedora/RHEL with dnf) and macOS
(Homebrew). Each one reads its settings from the repo's `.env`, with `.env.local` overriding it, and checks that every
value it needs is there before it changes anything. `.env.sample` lists and explains each setting.

```bash
cp .env.sample .env            # then set PGPASSWORD and the versions you want
```

## Setting up

Run these in order. The install scripts use `sudo` on Linux. `--dry-run` prints the commands that would change the
system instead of running them.

| Script | What it does | Needs in `.env` |
|---|---|---|
| `installPostgres.sh [--dry-run]` | Installs PostgreSQL (unless a server already runs at `PGHOST:PGPORT`), starts it, creates or updates the `PGUSER` login with `PGPASSWORD` and permission to create databases, then runs `testPostgres.sh` | `POSTGRES_VERSION PGHOST PGPORT PGUSER PGPASSWORD` |
| `testPostgres.sh` | Checks that the server answers, `PGUSER` signs in, and it may create databases | `PGHOST PGPORT PGUSER PGPASSWORD` |
| `installPython.sh [--check] [--dry-run]` | Installs Python with venv, pip and headers, then tests that it runs and makes virtualenvs. `--check` only tests | `PYTHON_VERSION ODOO_VERSION` |
| `installOdoo.sh [19\|20] [--dry-run]` | Installs the build libraries, downloads the Odoo release branch into `ODOO_PATH`, installs its requirements into the virtualenv `ODOO_VENV`, then tests that it runs. The argument overrides `ODOO_VERSION` | `ODOO_VERSION ODOO_PATH ODOO_VENV PYTHON_VERSION PG*` |

Odoo 19 runs on Python 3.10 to 3.14 and Odoo 20 on 3.12 to 3.14; the scripts refuse a combination outside that.
`installOdoo.sh` reuses an existing checkout in `ODOO_PATH` only when it is the same Odoo version, and never
overwrites one. It doesn't install wkhtmltopdf, which Odoo needs to print PDFs.

## Running

| Script | What it does |
|---|---|
| `startOdoo.sh` | Starts Odoo in the background on database `ODOO_DB`. Log: `odoo.out.log`, PID: `odoo.pid`, both in this folder |
| `stopOdoo.sh` | Stops it, shows the end of the log, and offers to delete the log |
| `installModule.sh <module>` | Installs a module into `ODOO_DB` and exits |
| `updateOdooModule.sh <module>` | Upgrades a module in `ODOO_DB` and exits |

These run Odoo with `ODOO_VENV`'s Python when that virtualenv exists, and with `python3` otherwise.
