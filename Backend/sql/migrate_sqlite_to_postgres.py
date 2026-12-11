"""
Migrate data from an existing SQLite database (or JSON fixture such as
`Backend/backup_all_fixed.json`) into PostgreSQL using Django's ORM/management
commands, while avoiding `contenttypes` / `auth.permission` PK collisions and
resetting PostgreSQL identity sequences afterward.

Usage examples (run from `Backend/` with your virtualenv active):
    # Option A: Migrate directly from an existing SQLite database file
    python sql/migrate_sqlite_to_postgres.py --sqlite db.sqlite3

    # Option B: Load an existing dumpdata JSON backup into PostgreSQL
    python sql/migrate_sqlite_to_postgres.py --fixture backup_all_fixed.json
"""

import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
SKIP_FIXTURE_MODELS = {"contenttypes.contenttype", "auth.permission", "admin.logentry"}


def run_manage(args, env=None):
    """Execute a Django `manage.py` command and raise on failure."""
    cmd = [sys.executable, str(BASE_DIR / "manage.py"), *args]
    merged_env = os.environ.copy()
    if env:
        merged_env.update(env)
    print(f"-> Running: {' '.join(cmd)}")
    subprocess.run(cmd, cwd=str(BASE_DIR), env=merged_env, check=True)


def sanitize_fixture(src_path: Path, dst_path: Path) -> int:
    """
    Strip auto-generated `contenttypes` / `auth.permission` rows from a JSON
    dump so `loaddata` does not conflict with PostgreSQL's freshly migrated schema.
    """
    with src_path.open("r", encoding="utf-8") as fh:
        records = json.load(fh)

    filtered = [
        item for item in records
        if item.get("model") not in SKIP_FIXTURE_MODELS
    ]
    with dst_path.open("w", encoding="utf-8") as fh:
        json.dump(filtered, fh, indent=2)
    return len(filtered)


def reset_postgres_sequences():
    """Reset PostgreSQL SERIAL / IDENTITY sequences for all installed Django apps."""
    sys.path.insert(0, str(BASE_DIR))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "HMS.settings")

    import django
    django.setup()

    from io import StringIO
    from django.core.management import call_command
    from django.db import connection

    app_labels = ["auth", "onboard", "apply", "reports"]
    sql_buf = StringIO()
    for label in app_labels:
        call_command("sqlsequencereset", label, stdout=sql_buf, no_color=True)

    statements = [s.strip() for s in sql_buf.getvalue().splitlines() if s.strip()]
    if statements:
        with connection.cursor() as cursor:
            for stmt in statements:
                cursor.execute(stmt)
        print(f"Reset {len(statements)} PostgreSQL sequence(s).")


def migrate_from_sqlite(sqlite_path: Path):
    """Export records from SQLite via `dumpdata`, migrate PostgreSQL, and load them."""
    if not sqlite_path.exists():
        raise FileNotFoundError(f"SQLite database not found: {sqlite_path}")

    with tempfile.TemporaryDirectory() as tmpdir:
        dump_path = Path(tmpdir) / "sqlite_export.json"
        # Use a temporary inline settings override or env flag if needed; here we dump
        # via Django by pointing a one-line python wrapper at the SQLite file.
        dump_script = (
            "import os, sys; "
            "os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'HMS.settings'); "
            "import django; django.setup(); "
            "from django.conf import settings; "
            f"settings.DATABASES['default'] = {{'ENGINE': 'django.db.backends.sqlite3', 'NAME': r'{sqlite_path.resolve()}'}}; "
            "from django.core.management import call_command; "
            f"call_command('dumpdata', exclude=['contenttypes', 'auth.permission', 'admin.logentry'], indent=2, output=r'{dump_path}')"
        )
        print(f"-> Exporting data from SQLite ({sqlite_path})...")
        subprocess.run([sys.executable, "-c", dump_script], cwd=str(BASE_DIR), check=True)

        run_manage(["migrate"])
        run_manage(["loaddata", str(dump_path)])
        reset_postgres_sequences()


def migrate_from_fixture(fixture_path: Path):
    """Sanitize an existing Django JSON fixture, migrate PostgreSQL, and load records."""
    if not fixture_path.exists():
        raise FileNotFoundError(f"Fixture file not found: {fixture_path}")

    with tempfile.TemporaryDirectory() as tmpdir:
        cleaned = Path(tmpdir) / "cleaned_fixture.json"
        count = sanitize_fixture(fixture_path, cleaned)
        print(f"-> Prepared {count} record(s) from {fixture_path.name}")

        run_manage(["migrate"])
        run_manage(["loaddata", str(cleaned)])
        reset_postgres_sequences()


def main():
    parser = argparse.ArgumentParser(
        description="Migrate HMS data from SQLite or a Django JSON backup into PostgreSQL."
    )
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--sqlite", type=Path, help="Path to source SQLite db file (e.g. db.sqlite3)")
    group.add_argument("--fixture", type=Path, help="Path to Django dumpdata JSON file (e.g. backup_all_fixed.json)")
    args = parser.parse_args()

    if args.sqlite:
        migrate_from_sqlite(args.sqlite)
    else:
        migrate_from_fixture(args.fixture)

    print("PostgreSQL migration completed successfully.")


if __name__ == "__main__":
    main()
