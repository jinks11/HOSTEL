# Hostel Management System (HMS)

Hostel Management System (HMS) is a multi-client accommodation management platform for privately owned student hostels. It provides a Django REST API (`Backend/`) and two Expo Router clients (`Frontend-app/` for mobile and `Frontend-web/` for web/cross-platform) serving landlords, caretakers, and student tenants.

> **Project status:** Active prototype / MVP. This repository contains working development flows, but it is not production-ready. See [docs/architecture.md](docs/architecture.md) for the current implementation boundary and MVP simplifications.

## Documentation

- [System Architecture & Workflows](docs/architecture.md)
- [REST API Reference](docs/api-reference.md)
- [PostgreSQL Setup](docs/database-postgresql.md)
- [Frontend & Google Maps Guide](docs/frontend-guide.md)

## Repository Structure

```text
HMS/
├── Backend/                 Django 5.2 REST API backed by PostgreSQL
│   ├── HMS/                 Django project settings and root URL routing
│   ├── onboard/             Users, registration, profiles, hostel blocks, wishlist, auth
│   ├── apply/               Applications, PDF contracts, payments, notifications
│   ├── reports/             Damage reports
│   ├── media/               Uploaded development media
│   ├── manage.py
│   └── requirements.txt
├── Frontend-app/            Expo SDK 54 / Expo Router mobile application
├── Frontend-web/            Expo SDK 54 / Expo Router + React Native Web client
├── Documents/               Project specification PDF
└── docs/                    Architecture, API, and frontend guides
```

There is no single workspace-level package manager. Install backend and client dependencies in their respective directories.

## Key Implemented Features

- **Authentication & Onboarding**: Custom email-based `User` model (`student` and `SuperAdmin` roles), JWT login/refresh/logout with token blacklisting, password change/reset codes, and multi-step tenant/landlord registration with image/signature uploads.
- **Hostel Management & Discovery**: Hostel block CRUD, block-level bedspace availability tracking (`total_bedspaces`, `available_bedspaces`), gender-policy filtering, feature tags, caretaker details, and wishlists.
- **Google Maps (`Frontend-web`)**: Interactive embedded Google Maps and external Open/Directions links on both tenant ([Searchview.jsx](Frontend-web/app/(tenant)/Searchview.jsx)) and landlord ([HostelDetails.jsx](Frontend-web/app/(super_admin)/HostelDetails.jsx)) hostel detail screens via [HostelMap.jsx](Frontend-web/components/HostelMap.jsx).
- **Applications & PDF Contracts**: Block-level applications (`PENDING` → `OFFERED` → `ACCEPTED` → `PAID`), auto-generated contracts, applicant signature upload, server-side PDF rendering (`xhtml2pdf`), and contract download.
- **Rooms, Beds & Tenancies**. Landlords and assigned caretakers can manage room layouts, assign paid tenants to beds, and record move-outs. Landlords can record agreed contract renewals while preserving the original signed PDF.
- **Payments & Financial Reports**: Payment initiation, verification, webhook verification, local `test_mode` simulation, tenant/landlord payment histories, and monthly/yearly financial summaries.
- **Damage Reports & Notifications**: Tenant damage report submission with images, landlord triage (`pending` → `in_progress` → `resolved`) with notes and soft-delete, and in-app notification feeds.

## Applying to a Hostel on the Web

In **Search**, find a hostel by name or location and open its details. Once the selected hostel loads, use the bookmark button to save it or choose **Apply**. These actions stay hidden while details are loading or if the request fails.

Choose **Apply Alone** for an individual application. To apply with other students, choose **Apply as a Group**, create a group, and share the invitation link. Each invited student opens the link, signs in, and selects **Join group**. Once at least two students have joined (including the organizer), the organizer can select **Submit group applications**. Each member receives an individual application for landlord review. If a member is ineligible or the hostel has too few available beds for the group, the submission creates no applications.

## Move-outs and Contract Renewals

On the web, open **Hostels**, select a hostel, and choose **Rooms and beds**. On the **Caretaker dashboard**, assigned caretakers can choose **Manage rooms and beds** for their hostel.

- **Record move-out** closes a paid tenancy, clears its bed assignment, and releases one bedspace in tenant Search and landlord Analytics. Repeating the same move-out leaves the count unchanged.
- **Renew contract** lets the landlord record a new end date and the agreed terms for a paid, finalized contract. The renewal starts on the current term's end date. HMS saves each extension alongside the original signed contract, and the tenant can read the renewal terms under **Applications** on the web.

For an existing installation, run the Django migrations in the backend setup below to add renewal records to the database.

## Prerequisites

- Python 3.13 (or compatible Python 3.x) with `venv`
- A running PostgreSQL database. See [PostgreSQL Setup](docs/database-postgresql.md).
- Node.js 22 or later and npm for Expo SDK 54
- Android Studio/emulator or Expo Go for mobile testing (iOS requires macOS and Xcode)

## Quick Start

### 1. Backend (`Backend/`)

Copy `Backend/.env.example` to `Backend/.env` and set the `DB_*` values for your PostgreSQL database before running migrations.

```bash
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install --upgrade "pip>=26.2"
python -m pip install --upgrade -r Backend/requirements.txt
cd Backend
python manage.py migrate
python manage.py check
python manage.py runserver 127.0.0.1:8000
```

Interactive API docs when running locally:
- Swagger UI: `http://127.0.0.1:8000/swagger/`
- ReDoc: `http://127.0.0.1:8000/redoc/`
- Django Admin: `http://127.0.0.1:8000/admin/`

### 2. Web Client (`Frontend-web/`)

`Frontend-web` is an Expo Router + React Native Web application:

```bash
cd Frontend-web
npm ci
npx expo start --web
```

Optional Google Maps Embed API v1 key (otherwise uses keyless embed fallback):

```bash
EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=your_api_key npx expo start --web
```

Include the web development server origin in `DJANGO_CORS_ALLOWED_ORIGINS` in `Backend/.env`. The development default includes `http://localhost:8081`.

### 3. Mobile Client (`Frontend-app/`)

```bash
cd Frontend-app
npm ci --legacy-peer-deps
npx expo start
```

For a physical device on your LAN, add the backend IP address to DJANGO_ALLOWED_HOSTS in Backend/.env and configure the API URL.

```bash
EXPO_PUBLIC_API_BASE_URL=http://192.168.1.10:8000 npx expo start
```

Set `EXPO_PUBLIC_WEB_URL` for mobile group invitations that should open the hosted web app. Without it, the app shares its native Expo link. Recipients can also paste an invitation into **Group applications**.

## Configuration (`Backend/.env`)

Copy `Backend/.env.example` to `Backend/.env` for local overrides. Never commit real credentials.

```dotenv
DJANGO_DEBUG=true
DJANGO_SECRET_KEY=replace-with-a-local-development-key
AI_API_KEY=
AI_ENABLED=false
PAYMENT_SIMULATION_ENABLED=true
PAYMENT_GATEWAY_API_KEY=
PAYMENT_GATEWAY_SECRET=
PAYMENT_GATEWAY_URL=https://api.paymentgateway.com
PAYMENT_WEBHOOK_SECRET=
BASE_URL=http://127.0.0.1:8000
FRONTEND_URL=http://localhost:8081
```

## Testing & Verification

Backend checks:

```bash
cd Backend
python manage.py check
python manage.py test
```

To check bed availability, group submission, and rollback when a member already has an application, run the tenant workflow suite from `Backend/`.

```bash
python manage.py test apply.test_web_tenant_workflows
```

Web bundle export check (`Frontend-web/`):

```bash
cd Frontend-web
npx expo export --platform web
```

## Known Limitations (MVP)

1. **Manual tenancy management**. Landlords and caretakers assign beds to paid tenants and record departures. A paid tenancy continues to hold its bed until move-out is recorded.
2. **Payment and email setup**. Local payment simulation requires `DJANGO_DEBUG=true`, `PAYMENT_SIMULATION_ENABLED=true`, and an unconfigured live gateway. Django uses its in-memory email backend when `EMAIL_HOST` is unset.
3. **Client parity**. The caretaker dashboard, room assignments, and renewal history are available on the web.
4. **Deadline worker**. From `Backend/`, run `python manage.py process_deadlines --watch` as a supervised process alongside Django. It checks every five minutes by default. Alternatively, schedule `python manage.py process_deadlines` every five minutes with your host's scheduler. It sends in-app reminders, expires overdue offers and unpaid contracts, and releases their bedspaces. Signed contracts have at least 24 hours to pay. If move-in is far enough away, the deadline is three days before move-in. An existing unpaid signed contract without a deadline receives at least 24 hours from the worker's first check. Configure email delivery separately.
5. **Production settings**. Set DJANGO_DEBUG=false with a strong DJANGO_SECRET_KEY and explicit DJANGO_ALLOWED_HOSTS, DJANGO_CORS_ALLOWED_ORIGINS and DJANGO_CSRF_TRUSTED_ORIGINS. Keep PAYMENT_SIMULATION_ENABLED=false. Set DJANGO_TRUST_PROXY_HTTPS=true only behind a proxy that overwrites the HTTPS header. Configure DJANGO_PROXY_COUNT for the trusted proxy chain so request throttling identifies clients correctly.
6. **Uploaded documents**. Route sensitive media through Django's authenticated media views. Configure public static hosting only for the hostel photo and profile picture folders. Keep database backups and uploaded documents outside version control.
7. **Payment gateway**. Settlement notifications must include the HMS payment reference, amount and currency. Confirm these fields against your provider's response format before enabling live checkout.
8. **Frontend API transport**. Set EXPO_PUBLIC_API_BASE_URL to the HTTPS API origin for release builds. The web build can omit it when the frontend and API share an HTTPS origin.
