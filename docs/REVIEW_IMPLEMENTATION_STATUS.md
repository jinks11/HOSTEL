# HMS Implementation Review Status

This document is an **additive review** of the HMS codebase. It catalogs implemented features, incomplete features, and known gaps that are missing from the existing documentation.

> **Constraint:** All existing documentation files (`docs/api-reference.md`, `docs/architecture.md`, `docs/database-postgresql.md`, `docs/frontend-guide.md`, `README.md`) are preserved exactly as-is. This file only adds new sections and entries for undocumented findings.

---

## 1. Implemented Features (Verified in Source Code)

### 1.1 Authentication & User Management (`onboard`)

| Feature | Implementation Location | Status |
|---------|------------------------|--------|
| Custom email-based User model (`USERNAME_FIELD = 'email'`) | `onboard/models.py:User` | Implemented |
| Two roles: `student` (tenant) and `SuperAdmin` (landlord) | `onboard/models.py:User.ROLE_CHOICES` | Implemented |
| JWT access + refresh tokens with blacklisting | `settings.py:SIMPLE_JWT`, `rest_framework_simplejwt.token_blacklist` | Implemented |
| Token claims include `role`, `user_id`, `email` | `onboard/API/serializers.py:CustomTokenObtainPairSerializer` | Implemented |
| Tenant registration (multipart: profile_picture, studentid) | `onboard/API/views.py:TenantRegisterView` | Implemented |
| Landlord registration (multipart: landlord_signature, nrc_number, phone required) | `onboard/API/views.py:LandlordRegisterView` | Implemented |
| Login/token obtain (`/api/token/`) | `onboard/API/urls.py`, `CustomTokenObtainPairView` | Implemented |
| Token refresh (`/api/token/refresh/`) | `onboard/API/urls.py` | Implemented |
| Logout (blacklist refresh token) | `onboard/API/views.py:LogoutView` | Implemented |
| Current user profile (`/api/me/`) | `onboard/API/views.py:CurrentUserView` | Implemented |
| Profile retrieve + partial update (multipart, image deletion flags) | `onboard/API/views.py:UserProfileView` | Implemented |
| Password change (old/new/confirm) | `onboard/API/views.py:ChangePasswordView` | Implemented |
| Password reset: request 6-digit code | `onboard/API/views.py:PasswordResetRequestView` | Implemented |
| Password reset: verify code | `onboard/API/views.py:PasswordResetVerifyView` | Implemented |
| Password reset: confirm with new password | `onboard/API/views.py:PasswordResetConfirmView` | Implemented |
| Account deletion (blocked if active ACCEPTED/PAID applications) | `onboard/API/views.py:DeleteAccountView` | Implemented |
| Debug mail outbox (DEBUG only, locmem backend) | `onboard/API/views.py:MailOutboxView` | Implemented |
| Auto-assign users to Tenant/Landlord Django groups on registration | `onboard/API/views.py:TenantRegisterView`, `LandlordRegisterView` | Implemented |
| `assign_landlord_permissions()` (object permissions for HostelBlock, User) | `onboard/API/serializers.py:assign_landlord_permissions` | Implemented |
| Image validation (size ≤ 5MB, JPEG/PNG only, Pillow integrity check) | `onboard/validators.py:validate_image` | Implemented |
| NRC number format validation (Zambian format) | `onboard/validators.py:validate_nrc` | Implemented |


### 1.2 Hostel Blocks & Wishlist (`onboard`)

| Feature | Implementation Location | Status |
|---------|------------------------|--------|
| HostelBlock CRUD (create, list, detail, update, delete) | `onboard/API/views.py:HostelBlockListCreateView`, `HostelBlockDetailView` | Implemented |
| Landlord-only block list (`/api/my_hostel_blocks/`) | `onboard/API/views.py:LandlordHostelBlockListView` | Implemented |
| Block-level bedspace tracking (`total_bedspaces`, `available_bedspaces`) | `onboard/models.py:HostelBlock` | Implemented |
| `available_bedspaces` auto-initialized to `total_bedspaces` on create | `onboard/models.py:HostelBlock.save()`, `onboard/API/serializers.py:HostelBlockSerializer.create()` | Implemented |
| `available_bedspaces` recalculated when `total_bedspaces` changes | `onboard/models.py:HostelBlock.save()` | Implemented |
| Dynamic available bedspaces computed from PAID application count (not stored value) | `onboard/API/views.py:HostelBlockListView.get()` | Implemented |
| Gender policy filtering (`co`, `male`, `female`) for student queries | `onboard/API/views.py:_allowed_gender_policies_for_user()` | Implemented |
| Deletion guarded against active PAID/ACCEPTED tenancies | `onboard/API/views.py:HostelBlockDetailView.destroy()` | Implemented |
| `bedspace_price` (per month, DecimalField) | `onboard/models.py:HostelBlock` | Implemented |
| `hostel_images` (JSONField, list of URLs) | `onboard/models.py:HostelBlock` | Implemented |
| `hostel_feature_tags` (JSONField, single-word tags) | `onboard/models.py:HostelBlock` | Implemented |
| `hostel_features` (free-text TextField) | `onboard/models.py:HostelBlock` | Implemented |
| Caretaker name/phone fields | `onboard/models.py:HostelBlock` | Implemented |
| `proof_of_ownership` file upload | `onboard/models.py:HostelBlock` | Implemented |
| `hostel_terms` and `rules` text fields | `onboard/models.py:HostelBlock` | Implemented |
| Wishlist add/remove/list with `is_in_wishlist` flag | `onboard/API/views.py:WishlistAddView`, `WishlistRemoveView`, `WishlistListView` | Implemented |
| `unique_together` constraint on (user, block) for wishlist | `onboard/models.py:Wishlist.Meta` | Implemented |


### 1.3 Applications & Contracts (`apply`)

| Feature | Implementation Location | Status |
|---------|------------------------|--------|
| Block-level application lifecycle: PENDING → OFFERED → ACCEPTED → PAID | `apply/models.py:Application` | Implemented |
| Terminal states: EXPIRED, REJECTED, CANCELLED | `apply/models.py:Application.STATUS_CHOICES` | Implemented |
| Application create (student applies to a block) | `apply/views.py:ApplicationCreateView` | Implemented |
| Duplicate active application prevention (per user per block) | `apply/API/serializers.py:ApplicationCreateSerializer.validate()` | Implemented |
| Bedspace availability check on application | `apply/API/serializers.py:ApplicationCreateSerializer.validate()` | Implemented |
| Reactivate cancelled application (PENDING) | `apply/API/serializers.py:ApplicationCreateSerializer.create()` | Implemented |
| My applications list (tenant) | `apply/views.py:UserApplicationListView` | Implemented |
| Landlord applications list (with `?block=` and `?status=` filters) | `apply/views.py:LandlordApplicationListView` | Implemented |
| Applicant profile view for landlord | `apply/views.py:ApplicantProfileView` | Implemented |
| Landlord review: offer (with accept_deadline) or reject | `apply/views.py:ApplicationReviewView` | Implemented |
| Applicant accept an OFFERED application | `apply/views.py:ApplicationAcceptView` | Implemented |
| Applicant cancel a PENDING application | `apply/views.py:ApplicationCancelView` | Implemented |
| Applicant decline an OFFERED application and notify the landlord | `apply/views.py:ApplicationDeclineView` | Implemented |
| Group invitations, member confirmation, and coordinated submission | `apply/views.py:GroupApplicationListCreateView`, `GroupApplicationDetailView` | Implemented |
| Auto-contract creation on OFFERED (post_save signal) | `apply/models.py:create_contract_for_offered_application` | Implemented |
| Contract creation on application accept | `apply/views.py:ApplicationAcceptView.post()` | Implemented |
| ContractTemplate CRUD for landlords | `apply/views.py:ContractTemplateCreateView`, `ContractTemplateListView` | Implemented |
| Contract detail retrieve (applicant or landlord) | `apply/views.py:ContractDetailView` | Implemented |
| Contract fill (dates, duration, signature draft) | `apply/views.py:ContractFillView` | Implemented |
| Contract finalize (signature upload, PDF generation via `xhtml2pdf`, immutable) | `apply/views.py:ContractFinalizeView`, `Backend/requirements.txt` | Implemented |
| Contract download (signed PDF) | `apply/views.py:ContractDownloadView` | Implemented |
| Contract legacy payment endpoint (`/apply/contracts/<id>/pay/`) | `apply/views.py:ContractPaymentView` | Implemented |
| Contract immutability enforced after finalization | `apply/models.py:Contract.clean()`, `apply/views.py:ContractFinalizeView` | Implemented |
| Application status → ACCEPTED on contract finalize | `apply/views.py:ContractFinalizeView.post()` | Implemented |
| `mark_payment()`: marks contract paid, app PAID, cancels other offers | `apply/models.py:Contract.mark_payment()` | Implemented |
| Payment initiation (`/api/payments/initiate/`) | `apply/views.py:PaymentInitiateView` | Implemented |
| Payment webhook (HMAC signature verification) | `apply/views.py:PaymentWebhookView` | Implemented |
| Payment verify by reference | `apply/views.py:PaymentVerifyView` | Implemented |
| Payment simulate (DEV only, HTML form) | `apply/views.py:PaymentSimulateView` | Implemented |
| Tenant payment history | `apply/views.py:TenantPaymentHistoryView` | Implemented |
| Landlord payment history (filters: block_id, status, date range) | `apply/views.py:LandlordPaymentHistoryView` | Implemented |
| Financial report (monthly/yearly, per hostel breakdown) | `apply/views.py:FinancialReportView` | Implemented |
| Notifications: list, unread filter, mark read (individual or all), count | `apply/views.py:NotificationListView`, `NotificationMarkReadView`, `NotificationCountView` | Implemented |
| `PaymentGatewayService` with test_mode auto-detection | `apply/services/payment_gateway.py:PaymentGatewayService` | Implemented |
| `send_notification()` helper (in-app + optional email) | `apply/services/notification.py:send_notification` | Implemented |
| Typed notification helpers (new_application, offered, accepted, rejected, expired, contract_signed, payment_received, payment_overdue) | `apply/services/notification.py` | Implemented |
| Contract HTML rendering (`render_contract_html`) | `apply/utils.py:render_contract_html` | Implemented |
| HTML→PDF generation and attachment (`html_to_pdf_and_attach`) | `apply/utils.py:html_to_pdf_and_attach` | Implemented |
| Application model methods: `offer()`, `accept()`, `reject()`, `expire()`, `withdraw()`, `leave_hostel()` | `apply/models.py:Application` | Implemented |
| HostelBlock model methods: `decrement_bedspace()`, `increment_bedspace()` | `onboard/models.py:HostelBlock` | Implemented |
| PasswordResetCode model methods: `generate_for_user()`, `is_valid()`, `mark_used()` | `onboard/models.py:PasswordResetCode` | Implemented |


### 1.4 Damage Reports (`reports`)

| Feature | Implementation Location | Status |
|---------|------------------------|--------|
| Tenant create damage report (multipart images) | `reports/views.py:TenantDamageReportCreationView` | Implemented |
| Image upload to storage, URLs stored in JSONField | `reports/API/serializers.py:DamageReportCreateSerializer.create()` | Implemented |
| Tenant list own reports (status filter) | `reports/views.py:TenantDamageReportListView` | Implemented |
| Landlord list received reports (status filter) | `reports/views.py:LandlordDamageReportListView` | Implemented |
| Landlord add note + notify tenant | `reports/views.py:LandlordAddNoteView` | Implemented |
| Landlord start fix (pending → in_progress) | `reports/views.py:LandlordStartFixView` | Implemented |
| Landlord resolve (in_progress → resolved) | `reports/views.py:LandlordResolveView` | Implemented |
| Landlord soft-delete resolved report (audit fields) | `reports/views.py:LandlordDeleteResolvedReportView` | Implemented |
| DamageReport model: soft_delete(), start_fix(), resolve() | `reports/models.py:DamageReport` | Implemented |
| Status choices: pending, in_progress, resolved | `reports/models.py:DamageReport.Status` | Implemented |
| Priority choices: low, medium, high | `reports/models.py:DamageReport.Priority` | Implemented |

### 1.5 Infrastructure & Configuration

| Feature | Implementation Location | Status |
|---------|------------------------|--------|
| PostgreSQL backend (`django.db.backends.postgresql`) | `Backend/HMS/settings.py:DATABASES` | Implemented |
| `psycopg2-binary` driver | `requirements.txt`, `Pipfile` | Installed |
| SSL mode configurable (`DB_SSLMODE`, default `prefer`) | `Backend/HMS/settings.py` | Implemented |
| `CONN_MAX_AGE` persistent connections | `Backend/HMS/settings.py` | Implemented |
| Swagger UI (`/swagger/`) and ReDoc (`/redoc/`) | `Backend/HMS/urls.py`, `drf-yasg` | Implemented |
| CORS origins configured | `Backend/HMS/settings.py:CORS_ALLOWED_ORIGINS` | Implemented |
| Django Admin | `django.contrib.admin`, `Backend/HMS/urls.py` | Implemented |
| REST framework: JWT auth, filter backends, IsAuthenticated default | `Backend/HMS/settings.py:REST_FRAMEWORK` | Implemented |
| Standalone PostgreSQL schema DDL | `Backend/sql/schema.sql` | Created |
| Parameterized SQL query reference | `Backend/sql/queries.sql` | Created |
| SQLite→PostgreSQL migration script | `Backend/sql/migrate_sqlite_to_postgres.py` | Created |
| JSON backup fixture (`backup_all_fixed.json`) | `Backend/backup_all_fixed.json` | Created |
| `add_landlord_group.py` standalone script | `Backend/add_landlord_group.py` | Created |


The web client routes shared pages such as `/Applications` to the signed-in user’s tenant or landlord portal on reload.

## 2. Incomplete Features (Partially Built or Stubbed)

### 2.1 Room / Bedspace Models — Commented Out (MVP Simplification)

- `Room` and `Bedspace` models are **commented out** in `onboard/models.py`.
- Room/Bedspace API routes are **commented out** in `onboard/API/urls.py`.
- `assign_bedspace_to_user` service import is **commented out** in `onboard/API/views.py`.
- `BedspaceInfoSerializer` is **commented out** in `apply/API/serializers.py`.
- `room` field on `Contract` is **commented out** in `apply/models.py`.
- `room_assigned_id` on `ApplicationDetailSerializer` is **commented out**.
- `room_id` on `ContractSerializer` is **commented out**.
- Occupancy is tracked at hostel-block level. Caretakers assign individual rooms manually.

### 2.2 Payment Gateway — Test Mode Only

- `PaymentGatewayService.test_mode` is `True` when `DEBUG=True`, when API keys are absent, when base URL is the placeholder `paymentgateway.com`, or under pytest.
- In test mode, `initiate_payment()` returns a simulated URL and `Payment.mark_success()` is auto-called immediately.
- **No real payment gateway integration** (MTN MoMo, Airtel Money, Zamtel, etc.) is configured or implemented.
- Development uses Django’s in-memory email backend by default. Set `EMAIL_HOST` and the corresponding SMTP settings in `Backend/.env` to deliver password reset and notification emails.

### 2.3 Periodic Jobs — Not Scheduled

- `Application.expire()` exists but is never called automatically (no Celery/cron/APScheduler).
- `Contract.check_payment_expiry()` exists but is never called automatically.
- `notify_applicant_expired()` exists but is never triggered.
- **Impact:** OFFERED applications never auto-expire; unpaid contracts never auto-cancel after deadline.

### 2.4 Frontend Parity Gaps

| Gap | `Frontend-app` (Mobile) | `Frontend-web` (Web) |
|-----|------------------------|----------------------|
| Password reset | Email code request, verification, and confirmation | Email code request, verification, and confirmation |
| Tenant payments | Present | Contract checkout, status verification, and payment history |
| Tenant damage reports | Present | Submission with photos and report status tracking |
| Group applications | Prototype | Student invitation and confirmation followed by group submission |
| Landlord screens | Present | Hostel management, application review, payments, analytics, and maintenance connected to the API |
| `(admin)` route group | Not present | Present but unwired (`AdminHome.jsx` references undefined `getAssignedHostels`, `getAdminStats`) |
| Google Maps embedded | Not implemented | Implemented (`HostelMap.jsx`) |

### 2.5 Placeholder / Stub Views

| View | Location | Issue |
|------|----------|-------|
| `FinancialReportView` | `onboard/API/views.py:350` | Returns hardcoded dummy data (`total_revenue: 100000`, etc.) — not connected to real payment data |
| `DamageReportView` | `onboard/API/views.py:362` | Returns hardcoded dummy data — not connected to real damage reports |

> Note: The real financial report and damage report endpoints live in `apply/views.py:FinancialReportView` and `reports/views.py` respectively. The stubs in `onboard/API/views.py` appear to be leftover placeholders.

## 3. Known Gaps Missing from Existing Documentation

The following items exist in code but are **not documented** in `docs/api-reference.md`, `docs/architecture.md`, `docs/database-postgresql.md`, `docs/frontend-guide.md`, or `README.md`.

### 3.1 Undocumented API Endpoints

| Endpoint | Method | Auth | Why Missing |
|----------|--------|------|-------------|
| `/api/debug/mail-outbox/` | GET | AllowAny (DEBUG only) | Not listed in api-reference.md |
| `/apply/application/<id>/decline/` | POST | Applicant | Declines an outstanding offer and optionally sends a reason to the landlord |
| `/apply/group-applications/` | GET/POST | Tenant | Lists joined groups or creates an invitation for a hostel block |
| `/apply/group-applications/<uuid>/` | GET/POST | Tenant | Opens an invitation or performs `join`, `leave`, or organizer-only `submit` |
| `/apply/contracts/<id>/pay/` | POST | Applicant | Listed as "Legacy direct contract payment endpoint" with no behavioral detail |
| `/api/onboarding/options/` | GET | Public | Listed in api-reference.md but response schema/format not documented |
| `/api/wishlist/` | GET | Authenticated | Listed but `is_in_wishlist`, `wishlist_count`, `occupied_bedspaces` response fields not documented |
| `/api/my_hostel_blocks/` | GET | Landlord | Listed but response fields (`hostel_feature_tags`, etc.) not documented |
| `/api/hostel_block/<id>/` | GET/PUT/PATCH/DELETE | Mixed | Listed but `occupancy_status`, `is_in_wishlist` computed fields not documented |
| `/apply/contract-templates/` | GET | Authenticated | Listed but no field details |
| `/apply/contract-templates/create/` | POST | Landlord | Listed but `landlord` auto-assignment not documented |
| `/apply/contracts/create/` | POST | Authenticated | Listed but requires `STATUS_ACCEPTED` application — precondition not documented |
| `/apply/contracts/<id>/fill/` | PATCH | Applicant | Listed but immutable check not documented |
| `/apply/contracts/<id>/finalize/` | POST | Applicant/Landlord | Listed but `signature_image` requirement and status transition (OFFERED/ACCEPTED → ACCEPTED) not documented |
| `/apply/api/payments/simulate/<reference>/` | GET/POST | Dev only | Documented as "Dev only" but HTML form behavior and `DEBUG` gating not documented |



### 3.2 Undocumented Model Methods

| Model | Method | Location | Purpose |
|-------|--------|----------|---------|
| `Application` | `offer()`, `accept()`, `reject()`, `expire()`, `withdraw()`, `leave_hostel()` | `apply/models.py` | State transition business logic |
| `Contract` | `mark_payment()`, `check_payment_expiry()`, `finalize()` | `apply/models.py` | Payment and lifecycle logic |
| `HostelBlock` | `decrement_bedspace()`, `increment_bedspace()`, `has_available_space()` | `onboard/models.py` | Bedspace inventory management |
| `HostelBlock` | `save()` override | `onboard/models.py` | Auto-initializes `available_bedspaces`, recalculates on `total_bedspaces` change |
| `PasswordResetCode` | `generate_for_user()`, `is_valid()`, `mark_used()` | `onboard/models.py` | Reset code lifecycle |
| `DamageReport` | `soft_delete()`, `start_fix()`, `resolve()` | `reports/models.py` | Status transitions and soft deletion |


### 3.3 Undocumented Code Files

| File | Purpose | Why Missing |
|------|---------|-------------|
| `Backend/onboard/views.py` | Django template views (`register_user`, `signup_view`, `setup_password_view`, `hostel_blocks_view`) | Non-API Django views, not covered in api-reference.md |
| `Backend/onboard/urls.py` | Non-API URL routes (`/register/`, `/signup/`, `/set_password/<id>/`) | Not mounted under `/api/`, not documented |
| `Backend/onboard/forms.py` | `UserSignupForm`, `PasswordSetupForm` (Django forms) | Used by template views, not documented |
| `Backend/onboard/validators.py` | `validate_image()` (Pillow-based image validation) | Referenced by models but not documented |
| `Backend/apply/utils.py` | `render_contract_html()`, `html_to_pdf_and_attach()` | PDF generation logic, not documented |
| `Backend/apply/services/notification.py` | `send_notification()` + typed `notify_*` helpers | Referenced in architecture.md but helper functions not enumerated |
| `Backend/add_landlord_group.py` | Standalone script to backfill SuperAdmin users into Landlord group | Not referenced anywhere in docs |
| `Backend/backup_all.json` | Empty (0 bytes) backup file | Not explained |
| `Backend/backup_all_fixed.json` | 30 KB JSON fixture for seeding | Referenced in database-postgresql.md but contents/schema not explained |
| `Backend/sql/schema.sql` | Standalone PostgreSQL 16 DDL | Referenced but table-by-table contents not summarized in docs |
| `Backend/sql/queries.sql` | Parameterized PostgreSQL queries | Referenced but query-by-query purpose not summarized in docs |
| `Backend/sql/migrate_sqlite_to_postgres.py` | SQLite→PostgreSQL migration script | Referenced but usage details (sequence reset, model exclusions) not in api-reference |


### 3.4 Undocumented Runtime Behavior & Inconsistencies

| Area | Finding | Risk |
|------|---------|------|
| `onboarding/options()` for `SuperAdmin` | Lists `required_fields` as `common_required` only — omits `landlord_signature`, `nrc_number`, `phone` which `UserSignupSerializer` requires for landlords | Frontend may not prompt for required landlord fields |
| `User.is_landlord` attribute | Referenced in `onboard/API/serializers.py:44` and `apply/views.py:36` via `getattr(user, 'is_landlord', False)` | `User` model has no `is_landlord` field — always `False`, silently falls back to role/group checks |
| `ApplicationAcceptView` vs model `accept()` | View calls `application.accept()` but model `accept()` does **not** change status to ACCEPTED (stays OFFERED per inline comment). View then sets status to ACCEPTED only in `ContractFinalizeView`. | State machine documentation is ambiguous; `ACCEPTED` status only reached at contract finalization |
| `ContractCreateView.perform_create()` | Requires `application.status == STATUS_ACCEPTED`, but `Application.accept()` never sets ACCEPTED | Contract creation may be blocked unless status is set elsewhere |
| `apply/views.py:164` | Passes `deadline_date` (a `date`) to `app.offer()` which expects a `datetime` | Type mismatch — `offer()` uses `deadline_date` directly as `accept_deadline` (a `DateField`), so it works but the comment says datetime |
| `Notification.NOTIFICATION_TYPES` | Does not include `'payment_reminder'`, but `notify_payment_overdue()` uses `notification_type='payment_reminder'` | Will fail DB constraint check on PostgreSQL (CHECK constraint) |
| `onboard/API/views.py` stubs | `FinancialReportView` and `DamageReportView` return hardcoded dummy data | Could be mistaken for real endpoints |
| `HMS/urls.py` route mounting | `onboard.API.urls` mounted under both `/api/` and `''` (root); `apply.API.urls` mounted under both `/apply/` and `''` | Duplicate route prefixes; potential for unexpected route resolution |
| `SECRET_KEY` | Hardcoded default `'django-insecure-...'` in settings.py | Production security risk if `.env` not deployed |
| `DEBUG` | Hardcoded `True` in settings.py | Production information disclosure risk |
| REST framework pagination | Not configured (`DEFAULT_PAGINATION_CLASS` absent) | Large querysets (hostel blocks, payments, notifications) returned unpaginated |
| REST framework rate limiting | Not configured | No brute-force protection on `/api/token/` or registration endpoints |


### 3.5 Environment Configuration Gaps

| Variable | In `.env.example` | In current `.env` | Documented? |
|----------|-------------------|-------------------|-------------|
| `DJANGO_SECRET_KEY` | Yes | Yes | README.md |
| `DB_NAME` | Yes (`hms_db`) | Yes (`postgres`) | database-postgresql.md |
| `DB_USER` | Yes (`postgres`) | Yes (`postgres`) | database-postgresql.md |
| `DB_PASSWORD` | Yes | Yes (placeholder) | database-postgresql.md |
| `DB_HOST` | Yes (`localhost`) | Yes (Supabase host) | database-postgresql.md |
| `DB_PORT` | Yes (`5432`) | Yes (`5432`) | database-postgresql.md |
| `DB_CONN_MAX_AGE` | Yes (`60`) | Yes (`60`) | database-postgresql.md |
| `DB_SSLMODE` | Yes (`prefer`) | Yes (`require`) | database-postgresql.md |
| `AI_API_KEY` | Yes | Yes | Not documented |
| `AI_ENABLED` | Yes | Yes | Not documented |
| `PAYMENT_GATEWAY_*` | Yes | Yes | Not documented |
| `BASE_URL` | Yes | Yes | frontend-guide.md |
| `FRONTEND_URL` | Yes | Yes | frontend-guide.md |

### 3.6 Test Coverage

- Existing suites cover user registration and authentication under `onboard/tests/`, and application workflows, notifications, signatures, and payments under `apply/tests/`. Some legacy scripts use filenames outside Django’s default discovery pattern (`test*.py`) or reference retired room and bedspace models.
- Run `python manage.py test apply.test_web_tenant_workflows` for group submission, offer decline, password reset, checkout session reuse, and multipart damage reports.


## 4. Summary of Action Items (Undocumented Gaps to Address)

If the team wishes to close the documentation gaps:

1. **Add missing endpoints to `docs/api-reference.md`**: debug mail outbox, contract `/pay/`, onboarding options response schema, wishlist computed fields, contract template CRUD, payment simulate.
2. **Document model methods**: `Application.*`, `Contract.mark_payment()`, `HostelBlock.*`, `PasswordResetCode.*`, `DamageReport.*`.
3. **Document undocumented files**: `onboard/views.py`, `onboard/forms.py`, `onboard/validators.py`, `apply/utils.py`, `apply/services/notification.py`, `add_landlord_group.py`, `sql/` contents.
4. **Flag inconsistencies**: `is_landlord` attribute, `NotificationTypes` missing `payment_reminder`, stub views in `onboard/API/views.py`.
5. **Document production risks**: hardcoded `SECRET_KEY`, `DEBUG=True`, no pagination, no rate limiting, locmem email backend.
6. **Document frontend gaps**: unwired `(admin)` routes and mobile group application prototype.
