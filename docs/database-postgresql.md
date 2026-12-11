# HMS PostgreSQL Database Guide

HMS uses **PostgreSQL** (`django.db.backends.postgresql` via `psycopg2-binary`) as its primary database backend.

## 1. Database Artifacts

- **Django Settings**: [Backend/HMS/settings.py](../Backend/HMS/settings.py) reads `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, `DB_CONN_MAX_AGE`, and `DB_SSLMODE` from `Backend/.env`.
- **Environment Template**: [Backend/.env.example](../Backend/.env.example)
- **Standalone Schema DDL**: [Backend/sql/schema.sql](../Backend/sql/schema.sql) (PostgreSQL 16 `CREATE TABLE`, `CHECK` constraints, `JSONB` columns, GIN & composite indexes).
- **SQL Query Reference**: [Backend/sql/queries.sql](../Backend/sql/queries.sql) (parameterized PostgreSQL queries for discovery, occupancy, tenancies, contracts, payments, financial reports, notifications, and damage reports).
- **SQLite / Backup Migration Script**: [Backend/sql/migrate_sqlite_to_postgres.py](../Backend/sql/migrate_sqlite_to_postgres.py).

## 2. Setting Up PostgreSQL Locally (PostgreSQL 16)

1. Ensure the PostgreSQL 16 service is running, then create the database and user (using `psql` or pgAdmin):

```sql
CREATE DATABASE hms_db;
CREATE USER hms_user WITH ENCRYPTED PASSWORD 'your_strong_password';
GRANT ALL PRIVILEGES ON DATABASE hms_db TO hms_user;
\c hms_db
GRANT ALL ON SCHEMA public TO hms_user;
```

2. Create `Backend/.env` from `Backend/.env.example` and configure your credentials:

```dotenv
DB_NAME=hms_db
DB_USER=hms_user
DB_PASSWORD=your_strong_password
DB_HOST=localhost
DB_PORT=5432
DB_CONN_MAX_AGE=0
DB_SSLMODE=prefer
```

3. Apply Django migrations:

```bash
cd Backend
python manage.py check
python manage.py migrate
```

## 3. Migrating Existing SQLite Data or JSON Backups

If you have an existing `db.sqlite3` file from earlier development:

```bash
cd Backend
python sql/migrate_sqlite_to_postgres.py --sqlite path/to/db.sqlite3
```

Or if you want to seed PostgreSQL from the repository's JSON backup ([Backend/backup_all_fixed.json](../Backend/backup_all_fixed.json)):

```bash
cd Backend
python sql/migrate_sqlite_to_postgres.py --fixture backup_all_fixed.json
```

The script automatically excludes stale `contenttypes.contenttype`, `auth.permission`, and `admin.logentry` entries before running `loaddata`, then runs `sqlsequencereset` so PostgreSQL `BIGINT` identity sequences stay synchronized with imported primary keys.

## 4. Key PostgreSQL Schema Notes

- **JSONB Columns**: `onboard_hostelblock.hostel_images`, `onboard_hostelblock.hostel_feature_tags`, `apply_payment.gateway_response`, and `reports_damagereport.images` map to PostgreSQL `jsonb` (allowing GIN indexing and `@>` tag containment queries).
- **Quoted Mixed-Case Columns**: `onboard_user."emergencyCont"`, `onboard_user."emergencyName"`, `reports_damagereport."tenantID_id"`, and `reports_damagereport."landlordID_id"` preserve Django's mixed-case attribute names and must be double-quoted in raw PostgreSQL queries.
- **Currency & Timestamps**: Monetary values use `NUMERIC(10, 2)` / `NUMERIC(12, 2)` (`ZMW`), and timestamps use `TIMESTAMPTZ`.
