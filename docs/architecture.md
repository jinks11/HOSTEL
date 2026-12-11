# HMS System Architecture

Hostel Management System (HMS) is a multi-client accommodation platform built around a single Django REST API backend and two Expo Router client applications (`Frontend-app` for mobile and `Frontend-web` for web/cross-platform).

## 1. Repository Layout

```text
HMS/
├── Backend/                  Django 5.2 + DRF REST API
│   ├── HMS/                  Project settings, root URL routing, WSGI/ASGI
│   ├── onboard/              Users, JWT auth, registration, hostel blocks, wishlist
│   ├── apply/                Applications, contracts (PDF), payments, notifications
│   ├── reports/              Tenant damage reports & landlord maintenance workflow
│   ├── media/                Uploaded user/hostel/contract media (dev)
│   ├── manage.py
│   └── requirements.txt
├── Frontend-app/             Expo Router mobile client (React Native 0.79 / Expo 54)
├── Frontend-web/             Expo Router web-first client (React Native Web / Expo 54)
├── Documents/                Project specification PDF
└── docs/                     Technical documentation
```

## 2. Backend Architecture

### Authentication & Roles (`onboard`)
- **Custom User Model** (`onboard.models.User`): Uses `email` as `USERNAME_FIELD`.
- **Roles**:
  - `student` (Tenant): Browses hostels, manages wishlist, submits applications, signs contracts, initiates payments, and submits damage reports.
  - `SuperAdmin` (Landlord): Manages owned `HostelBlock` listings, reviews applications, views financial reports, and triages damage reports.
- **JWT Tokens**: Powered by `rest_framework_simplejwt` with token blacklisting (`rest_framework_simplejwt.token_blacklist`) on `/api/auth/logout/`.

### MVP Occupancy Model (`HostelBlock`)
In the current MVP, `Room` and `Bedspace` models are commented out in `onboard/models.py` and `onboard/API/urls.py`. Capacity is tracked at the **hostel-block level**:
- `HostelBlock.total_bedspaces` and `HostelBlock.available_bedspaces` govern availability.
- Gender policies (`co`, `male`, `female`) are enforced on student queries via `_allowed_gender_policies_for_user` in `onboard/API/views.py`.
- Caretakers handle physical room/bedspace placement manually upon arrival.

### Core Lifecycle Flows

```text
1. Application Lifecycle (apply.models.Application)
   PENDING ──(landlord offers)──▶ OFFERED ──(tenant signs contract PDF)──▶ ACCEPTED ──(payment)──▶ PAID
      │                              │
      └──(withdraw / reject)         └──(deadline passed / reject)──▶ EXPIRED / REJECTED / CANCELLED

2. Contract & PDF Flow (apply.models.Contract + apply.utils)
   - Moving an application to OFFERED triggers a post_save signal that auto-creates a Contract.
   - Tenant fills dates/duration (/apply/contracts/<id>/fill/) and uploads signature image (/apply/contracts/<id>/finalize/).
   - Server renders HTML (apply.utils.render_contract_html) and generates a PDF via xhtml2pdf, setting immutable=True.

3. Payment Flow (apply.models.Payment + apply.services.payment_gateway)
   - Tenant initiates payment (/api/payments/initiate/) for a finalized contract.
   - PaymentGatewayService runs in test_mode when DEBUG=True or gateway keys are absent, auto-marking payments as success.
   - Payment.mark_success() marks Contract.payment_made=True, updates Application to PAID, cancels other active offers/accepted apps, and notifies both parties.

4. Damage Reports (reports.models.DamageReport)
   - Tenant creates report (/reports/api/damage-reports/create/) targeting a landlord.
   - Landlord adds notes, starts fix (pending -> in_progress), resolves (in_progress -> resolved), and may soft-delete resolved reports.
```

## 3. Client Architecture & Feature Parity

| Capability | `Frontend-app` (Mobile) | `Frontend-web` (Web / Cross-Platform) |
| --- | --- | --- |
| Framework | Expo 54 / Expo Router 5 | Expo 54 / Expo Router 6 + React Native Web |
| Token storage | `expo-secure-store` | `localStorage` on web, `expo-secure-store` on native |
| Auth & Onboarding | Tenant + Landlord multi-step wizards | Tenant + Landlord multi-step wizards |
| Hostel Discovery & Wishlist | Search, filters, details, wishlist | Search, filters, details, wishlist |
| Hostel Google Maps | Not implemented | Embedded Google Map + Directions on Hostel Details (`HostelMap.jsx`) |
| Applications & Contract Signing | Full flow + signature canvas | Full flow + signature canvas |
| Payments & Damage Reports | Tenant & Landlord screens wired | Landlord screens present; tenant `Payment` & `DamageReport` screens not yet ported |
| `(admin)` route group | Not present | Present in `app/(admin)/` but imports unwired API helpers |
