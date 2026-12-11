# Migration: SQLite → PostgreSQL

This HMS (Hospital Management System) Django backend has been configured to use
**PostgreSQL**. This document describes how to complete the migration and, if
needed, move existing data out of a SQLite database into PostgreSQL.

> **Note:** `*.sqlite3` and `.env` are gitignored (see `.gitignore`), so neither
> is tracked in version control.

---

## 1. Current configuration (already done)

`Backend/HMS/settings.py` already uses the PostgreSQL backend:

```python
DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': os.getenv('DB_NAME', 'hms_db'),
        'USER': os.getenv('DB_USER', 'postgres'),
        'PASSWORD': os.getenv('DB_PASSWORD', ''),
        'HOST': os.getenv('DB_HOST', 'localhost'),
        'PORT': os.getenv('DB_PORT', '5432'),
        'CONN_MAX_AGE': int(os.getenv('DB_CONN_MAX_AGE', '60')),
        'OPTIONS': {'sslmode': DB_SSLMODE},
    }
}
```

The Python driver `psycopg2-binary` is already declared in
`requirements.txt` and `Pipfile`.

A `Backend/.env` file has been created from `.env.example` with the PostgreSQL
variables. **Update `DB_PASSWORD` (and `DB_USER`/`DB_HOST` if needed) before
running the commands below.**

---

## 2. Install Python dependencies

From `Backend/`:

```cmd
py -m pip install -r requirements.txt
```

This installs Django, DRF, and `psycopg2-binary` (the PostgreSQL adapter).

Verify the driver imports:

```cmd
py -c "import psycopg2; print('psycopg2 OK')"
py -c "import django; print('Django', django.VERSION)"
```

---

## 3. Install and start PostgreSQL

You need a PostgreSQL server running. Options:

### Windows (installer)
- Download and install from https://www.postgresql.org/download/windows/
- During setup, note the `postgres` superuser password you choose.
- The service usually starts automatically.

### Verify it's running
```cmd
pg_isready -h localhost -p 5432
```

---

## 4. Create the database and user

Connect as the `postgres` superuser (you'll be prompted for the password you set during installation):

```cmd
psql -U postgres -h localhost -p 5432
```

Then inside the `psql` prompt:

```sql
CREATE USER hms_user WITH PASSWORD 'your_secure_password';
CREATE DATABASE hms_db OWNER hms_user;
GRANT ALL PRIVILEGES ON DATABASE hms_db TO hms_user;
\q
```

Update `Backend/.env` to match:

```ini
DB_NAME=hms_db
DB_USER=hms_user
DB_PASSWORD=your_secure_password
DB_HOST=localhost
DB_PORT=5432
```

> You can also keep `DB_USER=postgres` and use the postgres superuser directly,
> but a dedicated application user is recommended.

---

## 5. Run Django migrations

From `Backend/`:

```cmd
py manage.py makemigrations
py manage.py migrate
```

This creates all tables in PostgreSQL for the `onboard`, `apply`, and `reports`
apps (plus Django's built-in auth/contenttypes/admin tables).

Verify tables were created:

```cmd
psql -U hms_user -d hms_db -h localhost -c "\dt"
```

Create a superuser (needed to access Django admin):

```cmd
py manage.py createsuperuser
```

---

## 6. Migrate existing data from SQLite (if you have a SQLite DB)

Skip this section if this is a fresh PostgreSQL install with no existing data.

### 6a. Point Django temporarily at SQLite
If your app is still running against SQLite, create a temporary settings override
or use the existing SQLite `db.sqlite3` file and run:

```cmd
# From the SQLite-backed environment
py manage.py dumpdata --natural-foreign --natural-primary \
    -e contenttypes -e auth.Permission \
    > hms_backup.json
```

This excludes `contenttypes` and `auth.Permission` (which PostgreSQL migration
creates natively) to avoid conflicts.

### 6b. Load into PostgreSQL
1. Switch `Backend/.env` to PostgreSQL (steps 3–4 above).
2. Run `py manage.py migrate` to create empty tables.
3. Load the data:

```cmd
py manage.py loaddata hms_backup.json
```

### Alternative: pg_loader (bulk SQLite → PostgreSQL)
For larger databases, [`pg_loader`](https://pgloader.io/) can migrate a SQLite
file directly into PostgreSQL:

```bash
pg_loader sqlite:///path/to/db.sqlite3 postgresql://hms_user:password@localhost:5432/hms_db
```

Then run `py manage.py migrate --run-syncdb` only if schema adjustments are
needed (normally not required if models match).

---

## 7. Verify the application

Start the development server:

```cmd
py manage.py runserver
```

Visit `http://127.0.0.1:8000/admin` and log in with the superuser created in
step 5. Confirm you can query the `onboard_user`, `apply_application`,
`reports_damagereport`, etc. tables.

---

## 8. Files changed / created

| File | Action |
|------|--------|
| `Backend/.env` | Created with PostgreSQL connection variables |
| `Backend/HMS/settings.py` | Already PostgreSQL-configured (no change needed) |
| `Backend/requirements.txt` | Already includes `psycopg2-binary` |
| `Backend/MIGRATION_TO_POSTGRES.md` | Created (this document) |

---

## Troubleshooting

| Problem | Likely cause / fix |
|---------|--------------------|
| `psycopg2.OperationalError` | PostgreSQL not running, wrong host/port/password, or database doesn't exist. Check `pg_isready` and `.env`. |
| `django.db.utils.NotSupportedError` | SQLite-specific field/feature used. The models here use `JSONField`, `DecimalField`, etc., all supported on PostgreSQL. |
| `relation "…" does not exist` | Migrations not run. Run `py manage.py migrate`. |
| `permission denied for table` | The `DB_USER` doesn't own the schema/tables. Grant privileges or use the database owner. |

---

## Next steps for production

- Set `DEBUG=False` and a strong `DJANGO_SECRET_KEY` in `.env`.
- Use a managed PostgreSQL service or production-grade server.
- Set `DB_SSLMODE=require` (or `verify-full`) and provide SSL certificates if your provider requires TLS.
- Rotate the `postgres` superuser password and restrict `hms_user` privileges.