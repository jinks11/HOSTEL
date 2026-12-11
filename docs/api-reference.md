# HMS REST API Reference

Base URL in local development: `http://127.0.0.1:8000`

Interactive schemas are available when the backend is running:
- **Swagger UI**: `/swagger/`
- **ReDoc**: `/redoc/`

> **Routing note:** `Backend/HMS/urls.py` mounts `onboard.API.urls` under both `/api/` and `''`, and mounts `apply.API.urls` under both `/apply/` and `''`. Examples below use the explicit prefix shown in the app URL modules.

All endpoints require `Authorization: Bearer <access_token>` unless marked **Public**.

---

## 1. Authentication & User Profile (`onboard`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/onboarding/options/` (or `/onboarding/options/`) | Public | Returns required/optional onboarding fields per role |
| `POST` | `/api/register/tenant/` | Public | Multipart tenant registration (supports `profile_picture`, `studentid`) |
| `POST` | `/api/register/landlord/` | Public | Multipart landlord registration (requires `landlord_signature`, `nrc_number`, `phone`) |
| `POST` | `/api/token/` | Public | Obtain JWT `access` and `refresh` tokens (`email` + `password`) |
| `POST` | `/api/token/refresh/` | Public | Refresh JWT `access` token |
| `POST` | `/api/auth/logout/` | Authenticated | Blacklist `refresh` token (`{"refresh": "..."}`) |
| `GET` | `/api/me/` | Authenticated | Return serialized current user |
| `GET` / `PATCH` | `/api/profile/` | Authenticated | Retrieve or partially update current user profile (multipart supported) |
| `POST` | `/api/auth/password-change/` | Authenticated | Change password (`old_password`, `new_password`) |
| `DELETE` | `/api/auth/delete-account/` | Authenticated | Delete authenticated user account |
| `POST` | `/api/auth/password-reset/` | Public | Request 6-digit password reset code |
| `POST` | `/api/auth/password-reset/verify/` | Public | Verify 6-digit reset code |
| `POST` | `/api/auth/password-reset/confirm/` | Public | Confirm password reset with `email`, `code`, `new_password`, `confirm_password` |

---

## 2. Hostel Blocks & Wishlist (`onboard`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/hostel_blocks/` | Authenticated / Gender-filtered for students | Browse hostel blocks (supports filtering, search, ordering) |
| `GET` | `/api/my_hostel_blocks/` | Landlord | List hostel blocks owned by the authenticated landlord |
| `POST` | `/api/hostel_blocks/create/` | Landlord | Create a hostel block (multipart images & `proof_of_ownership`) |
| `GET` / `PUT` / `PATCH` / `DELETE` | `/api/hostel_block/<id>/` | Read: Authenticated; Write: Owner/Admin | Retrieve, update, or delete a hostel block |
| `GET` | `/api/wishlist/` | Authenticated | List current user's saved hostel blocks |
| `POST` | `/api/wishlist/add/` | Authenticated | Add `{"block_id": <id>}` to wishlist |
| `POST` | `/api/wishlist/remove/` | Authenticated | Remove `{"block_id": <id>}` from wishlist |

---

## 3. Applications & Contracts (`apply`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/apply/apply/` | Authenticated | Submit application for `{"block": <id>}` |
| `GET` | `/apply/my-applications/` | Authenticated | List current tenant's applications |
| `GET` | `/apply/landlord/applications/` | Landlord | List applications for landlord's blocks |
| `GET` | `/apply/application/<application_id>/applicant-profile/` | Landlord (block owner) | View applicant profile details |
| `POST` | `/apply/application/<id>/review/` | Landlord (block owner) | `{"action": "offer", "accept_deadline": "YYYY-MM-DD"}` or `{"action": "reject", "reason": "..."}` |
| `POST` | `/apply/application/<id>/accept/` | Applicant | Accept an `OFFERED` application and ensure a `Contract` exists |
| `POST` | `/apply/application/<id>/cancel/` | Applicant | Withdraw a `PENDING` application |
| `GET` | `/apply/contract-templates/` | Authenticated | List contract templates |
| `POST` | `/apply/contract-templates/create/` | Landlord | Create contract template |
| `POST` | `/apply/contracts/create/` | Authenticated | Create contract instance |
| `GET` | `/apply/contracts/<id>/` | Applicant / Landlord | Retrieve contract details |
| `PATCH` | `/apply/contracts/<id>/fill/` | Applicant | Fill `start_date`, `end_date`, `stay_duration_months` |
| `POST` | `/apply/contracts/<id>/finalize/` | Applicant / Landlord | Multipart upload of `signature_image` (JPEG/PNG ≤ 5 MB); generates PDF & marks immutable |
| `GET` | `/apply/contracts/<id>/download/` | Applicant / Landlord | Download generated signed contract PDF |
| `POST` | `/apply/contracts/<id>/pay/` | Applicant | Legacy direct contract payment endpoint |

---

## 4. Payments, Financial Reports & Notifications (`apply`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/apply/api/payments/initiate/` (or `/api/payments/initiate/`) | Applicant | Initiate payment (`contract_id`, `payment_method`, optional `phone_number`) |
| `POST` | `/apply/api/payments/webhook/` | Gateway (HMAC signature) | Payment gateway callback webhook |
| `GET` | `/apply/api/payments/verify/<reference>/` | Authenticated | Verify payment status by reference |
| `POST` | `/apply/api/payments/simulate/<reference>/` | Dev only | Simulate payment completion in local development |
| `GET` | `/apply/api/payments/history/` | Tenant | List authenticated tenant's payments |
| `GET` | `/apply/api/payments/landlord/history/` | Landlord | List received payments (filters: `block_id`, `status`, `start_date`, `end_date`) |
| `GET` | `/apply/api/reports/financial/` | Landlord | Revenue breakdown by `period` (`monthly` / `yearly`), `year`, and `block_id` |
| `GET` | `/apply/api/notifications/` | Authenticated | List notifications (`?unread_only=true` supported) |
| `GET` | `/apply/api/notification/count/` | Authenticated | Return unread notification count |
| `POST` | `/apply/api/notifications/mark-read/` | Authenticated | Mark specific `notification_ids` or `mark_all: true` as read |

---

## 5. Damage Reports (`reports`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/reports/api/damage-reports/create/` | Student | Create damage report (multipart `uploaded_images`, `landlord_id`, `description`, `location`, `priority`) |
| `GET` | `/reports/api/damage-reports/my/` | Student | List tenant's submitted reports (`?status=` filter) |
| `GET` | `/reports/api/damage-reports/landlord/` | Landlord | List landlord's received reports (`?status=` filter) |
| `PATCH` | `/reports/api/damage-reports/<id>/add-note/` | Landlord (owner) | Attach `landlord_note` and notify tenant |
| `PATCH` | `/reports/api/damage-reports/<id>/start-fix/` | Landlord (owner) | Transition `pending` → `in_progress` |
| `PATCH` | `/reports/api/damage-reports/<id>/resolve/` | Landlord (owner) | Transition `in_progress` → `resolved` |
| `DELETE` | `/reports/api/damage-reports/<id>/delete/` | Landlord (owner) | Soft-delete a `resolved` report |
