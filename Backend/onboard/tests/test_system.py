import io
from datetime import date, timedelta
from unittest.mock import patch

from django.conf import settings
from django.core import mail
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework import status
from rest_framework.test import APIClient
from django.core.files.uploadedfile import SimpleUploadedFile

from ..models import User, HostelBlock, PasswordResetCode, Wishlist


class BaseTestCase(TestCase):
    """Shared helpers for all view tests."""

    def setUp(self):
        self.client = APIClient()

        self.tenant = User.objects.create_user(
            email="tenant@test.com",
            password="TenantPass123!",
            name="Test Tenant",
            gender="male",
            phone="260977111111",
            nrc_number="111111/11/1",
            role="student",
            university="UNZA",
            study_program="Computer Science",
        )

        self.landlord = User.objects.create_user(
            email="landlord@test.com",
            password="LandlordPass123!",
            name="Test Landlord",
            phone="260977222222",
            nrc_number="222222/22/2",
            role="SuperAdmin",
        )

        self.hostel = HostelBlock.objects.create(
            name="Alpha Block",
            location="123 Main St",
            room_count=5,
            total_bedspaces=20,
            available_bedspaces=20,
            bedspace_price=1500.00,
            gender_policy="co",
            landlord=self.landlord,
        )

    # -- helpers ---------------------------------------------------------------

    def create_test_image(self, name="test.png", size=(100, 100), color="blue"):
        buf = io.BytesIO()
        Image.new("RGB", size, color).save(buf, "PNG")
        buf.seek(0)
        return SimpleUploadedFile(name, buf.read(), content_type="image/png")

    def get_tokens(self, email, password):
        resp = self.client.post(
            "/api/token/", {"email": email, "password": password}, format="json"
        )
        return resp.data.get("access"), resp.data.get("refresh")

    def auth_as(self, email, password):
        access, refresh = self.get_tokens(email, password)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        return access, refresh


# =============================================================================
# PASSWORD RESET FLOW  (the main focus)
# =============================================================================
class PasswordResetRequestViewTests(BaseTestCase):
    """POST /api/auth/password-reset/"""

    def test_reset_request_sends_email_with_code(self):
        """Valid email triggers a code email via locmem backend."""
        resp = self.client.post(
            "/api/auth/password-reset/", {"email": "tenant@test.com"}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        # locmem backend stores sent mails in django.core.mail.outbox
        self.assertGreaterEqual(len(mail.outbox), 1)
        last_mail = mail.outbox[-1]
        self.assertIn("tenant@test.com", last_mail.to)
        # The code should be persisted
        self.assertTrue(
            PasswordResetCode.objects.filter(user__email="tenant@test.com").exists()
        )

    def test_reset_request_unknown_email_still_200(self):
        """Unknown email must NOT reveal that it does not exist."""
        resp = self.client.post(
            "/api/auth/password-reset/", {"email": "nobody@test.com"}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        # No email should have been sent
        self.assertEqual(len(mail.outbox), 0)

    def test_reset_request_missing_email_field(self):
        resp = self.client.post("/api/auth/password-reset/", {}, format="json")
        self.assertIn(resp.status_code, [status.HTTP_400_BAD_REQUEST])


class PasswordResetConfirmViewTests(BaseTestCase):
    """POST /api/auth/password-reset/confirm/"""

    def _request_code(self, email="tenant@test.com"):
        """Trigger a reset request and return the code from the email."""
        self.client.post("/api/auth/password-reset/", {"email": email}, format="json")
        return mail.outbox[-1].body.splitlines()[0].rsplit(' ', 1)[-1]

    def test_confirm_resets_password(self):
        code = self._request_code()
        resp = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "email": "tenant@test.com",
                "code": code,
                "new_password": "NewSecure999!",
                "confirm_password": "NewSecure999!",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

        # Old password must no longer work
        self.tenant.refresh_from_db()
        self.assertFalse(self.tenant.check_password("TenantPass123!"))
        self.assertTrue(self.tenant.check_password("NewSecure999!"))

    def test_confirm_wrong_code_fails(self):
        self._request_code()
        resp = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "email": "tenant@test.com",
                "code": "WRONG!",
                "new_password": "NewSecure999!",
                "confirm_password": "NewSecure999!",
            },
            format="json",
        )
        self.assertIn(resp.status_code, [status.HTTP_400_BAD_REQUEST])

    def test_confirm_mismatched_passwords_fails(self):
        code = self._request_code()
        resp = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "email": "tenant@test.com",
                "code": code,
                "new_password": "NewSecure999!",
                "confirm_password": "Different999!",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_confirm_expired_code_fails(self):
        code = self._request_code()
        # Manually expire the code
        pc = PasswordResetCode.objects.filter(user__email="tenant@test.com").latest("created_at")
        pc.expires_at = timezone.now() - timedelta(hours=2)
        pc.save(update_fields=["expires_at"])

        resp = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "email": "tenant@test.com",
                "code": code,
                "new_password": "NewSecure999!",
                "confirm_password": "NewSecure999!",
            },
            format="json",
        )
        self.assertIn(resp.status_code, [status.HTTP_400_BAD_REQUEST])


class PasswordResetFullFlowTest(BaseTestCase):
    """End-to-end: request → get code from debug endpoint → confirm → login."""

    @override_settings(DEBUG=True)
    def test_full_reset_then_login(self):
        # 1. Request reset
        self.client.post(
            "/api/auth/password-reset/", {"email": "tenant@test.com"}, format="json"
        )

        # 2. Retrieve the code from the debug mail-outbox endpoint (admin only)
        admin = User.objects.create_superuser("outbox-admin@test.com", "AdminPass123!", name="Admin")
        self.client.force_authenticate(user=admin)
        resp = self.client.get("/debug/mail-outbox/")
        self.client.force_authenticate(user=None)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        emails = resp.data
        self.assertGreaterEqual(len(emails), 1)
        # The body should contain the 6-digit code
        body = emails[-1]["body"]
        code = body.splitlines()[0].rsplit(' ', 1)[-1]
        stored = PasswordResetCode.objects.get(user__email="tenant@test.com")
        self.assertTrue(stored.matches(code))

        # 3. Confirm reset
        new_pw = "BrandNew456!"
        resp = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "email": "tenant@test.com",
                "code": code,
                "new_password": new_pw,
                "confirm_password": new_pw,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

        # 4. Login with new password
        resp = self.client.post(
            "/api/token/",
            {"email": "tenant@test.com", "password": new_pw},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn("access", resp.data)


class DebugMailOutboxViewTests(BaseTestCase):
    """GET /debug/mail-outbox/"""

    def setUp(self):
        super().setUp()
        self.admin = User.objects.create_superuser("debug-admin@test.com", "AdminPass123!", name="Debug Admin")

    def test_unauthenticated_rejected(self):
        resp = self.client.get("/debug/mail-outbox/")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    @override_settings(DEBUG=True)
    def test_returns_empty_list_when_no_mail(self):
        mail.outbox.clear()
        self.client.force_authenticate(user=self.admin)
        resp = self.client.get("/debug/mail-outbox/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data, [])

    @override_settings(DEBUG=True)
    def test_returns_mail_contents(self):
        mail.outbox.clear()
        # Send a password reset to populate outbox
        self.client.post(
            "/api/auth/password-reset/", {"email": "tenant@test.com"}, format="json"
        )
        self.client.force_authenticate(user=self.admin)
        resp = self.client.get("/debug/mail-outbox/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(resp.data), 1)
        self.assertIn("subject", resp.data[0])
        self.assertIn("body", resp.data[0])
        self.assertIn("to", resp.data[0])

    @override_settings(DEBUG=False)
    def test_blocked_when_debug_false(self):
        self.client.force_authenticate(user=self.admin)
        resp = self.client.get("/debug/mail-outbox/")
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)


# =============================================================================
# TOKEN / AUTH
# =============================================================================
class TokenViewTests(BaseTestCase):
    def test_obtain_token_pair(self):
        resp = self.client.post(
            "/api/token/",
            {"email": "tenant@test.com", "password": "TenantPass123!"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn("access", resp.data)
        self.assertIn("refresh", resp.data)

    def test_obtain_token_wrong_password(self):
        resp = self.client.post(
            "/api/token/",
            {"email": "tenant@test.com", "password": "wrong"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)


class LogoutViewTests(BaseTestCase):
    def test_logout_blacklists_refresh(self):
        access, refresh = self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.post("/api/auth/logout/", {"refresh": refresh}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

    def test_logout_missing_refresh(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.post("/api/auth/logout/", {}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_logout_unauthenticated(self):
        resp = self.client.post("/api/auth/logout/", {"refresh": "x"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)


# =============================================================================
# CURRENT USER
# =============================================================================
class CurrentUserViewTests(BaseTestCase):
    def test_returns_current_user(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.get("/api/me/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["email"], "tenant@test.com")

    def test_unauthenticated(self):
        resp = self.client.get("/api/me/")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)


# =============================================================================
# CHANGE PASSWORD
# =============================================================================
class ChangePasswordViewTests(BaseTestCase):
    def test_change_password_success(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.post(
            "/api/auth/change-password/",
            {
                "old_password": "TenantPass123!",
                "new_password": "Changed999!",
                "confirm_password": "Changed999!",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.tenant.refresh_from_db()
        self.assertTrue(self.tenant.check_password("Changed999!"))

    def test_change_password_wrong_old(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.post(
            "/api/auth/change-password/",
            {
                "old_password": "WrongOld!",
                "new_password": "Changed999!",
                "confirm_password": "Changed999!",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)


# =============================================================================
# DELETE ACCOUNT
# =============================================================================
class DeleteAccountViewTests(BaseTestCase):
    def test_delete_account_success(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        missing_password = self.client.delete("/api/auth/delete-account/")
        self.assertEqual(missing_password.status_code, status.HTTP_400_BAD_REQUEST)
        resp = self.client.delete(
            "/api/auth/delete-account/", {'current_password': 'TenantPass123!'}, format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertFalse(User.objects.filter(email="tenant@test.com").exists())

    def test_landlord_cannot_delete_an_account_with_active_bookings(self):
        from apply.models import Application, STATUS_PAID

        Application.objects.create(applicant=self.tenant, block=self.hostel, status=STATUS_PAID)
        self.auth_as('landlord@test.com', 'LandlordPass123!')
        resp = self.client.delete(
            '/api/auth/delete-account/', {'current_password': 'LandlordPass123!'}, format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(HostelBlock.objects.filter(pk=self.hostel.pk).exists())

    def test_delete_account_unauthenticated(self):
        resp = self.client.delete("/api/auth/delete-account/")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)


# =============================================================================
# REGISTRATION
# =============================================================================
class TenantRegisterViewTests(BaseTestCase):
    def test_register_tenant(self):
        resp = self.client.post(
            "/api/register/tenant/",
            {
                "email": "newtenant@test.com",
                "name": "New Tenant",
                "password": "StrongPass1!",
                "password2": "StrongPass1!",
                "phone": "260977333333",
                "nrc_number": "333333/33/3",
                "university": "CBU",
                "study_program": "Engineering",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertIn("access", resp.data)
        self.assertTrue(User.objects.filter(email="newtenant@test.com", role="student").exists())

    def test_register_tenant_password_mismatch(self):
        resp = self.client.post(
            "/api/register/tenant/",
            {
                "email": "fail@test.com",
                "name": "Fail",
                "password": "StrongPass1!",
                "password2": "Different1!",
                "phone": "260977444444",
                "nrc_number": "444444/44/4",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)


class LandlordRegisterViewTests(BaseTestCase):
    def test_register_landlord(self):
        image = io.BytesIO()
        Image.new('RGB', (8, 8), 'blue').save(image, 'PNG')
        signature = SimpleUploadedFile('signature.png', image.getvalue(), content_type='image/png')
        resp = self.client.post(
            "/api/register/landlord/",
            {
                "email": "newlandlord@test.com",
                "name": "New Landlord",
                "landlord_signature": signature,
                "password": "StrongPass1!",
                "password2": "StrongPass1!",
                "phone": "260977555555",
                "nrc_number": "555555/55/5",
            },
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertIn("access", resp.data)
        self.assertTrue(
            User.objects.filter(email="newlandlord@test.com", role="SuperAdmin").exists()
        )


# =============================================================================
# HOSTEL BLOCK
# =============================================================================
class HostelBlockListViewTests(BaseTestCase):
    def test_list_hostels_unauthenticated(self):
        resp = self.client.get("/api/hostel_blocks/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(resp.data), 1)

    def test_list_hostels_contains_fields(self):
        resp = self.client.get("/api/hostel_blocks/")
        block = resp.data[0]
        self.assertIn("name", block)
        self.assertIn("available_bedspaces", block)
        self.assertIn("has_vacancy", block)
        self.assertIn("bedspace_price", block)
        self.assertIn("gender_policy", block)

    def test_tenant_only_sees_matching_gender_and_co(self):
        HostelBlock.objects.create(
            name="Female Block",
            location="Female Lane",
            room_count=3,
            total_bedspaces=9,
            available_bedspaces=9,
            bedspace_price=1400.00,
            gender_policy="female",
            landlord=self.landlord,
        )
        HostelBlock.objects.create(
            name="Male Block",
            location="Male Lane",
            room_count=3,
            total_bedspaces=9,
            available_bedspaces=9,
            bedspace_price=1400.00,
            gender_policy="male",
            landlord=self.landlord,
        )

        self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.get("/api/hostel_blocks/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        names = {row["name"] for row in resp.data}
        self.assertIn("Alpha Block", names)  # co
        self.assertIn("Male Block", names)
        self.assertNotIn("Female Block", names)


class HostelBlockDetailViewTests(BaseTestCase):
    def test_retrieve_hostel(self):
        resp = self.client.get(f"/api/hostel_block/{self.hostel.id}/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["name"], "Alpha Block")

    def test_update_hostel_by_owner(self):
        self.auth_as("landlord@test.com", "LandlordPass123!")
        resp = self.client.patch(
            f"/api/hostel_block/{self.hostel.id}/",
            {"location": "456 New St"},
            format="json",
        )
        self.assertIn(resp.status_code, [status.HTTP_200_OK])
        self.hostel.refresh_from_db()
        self.assertEqual(self.hostel.location, "456 New St")

    def test_update_hostel_by_non_owner_fails(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.patch(
            f"/api/hostel_block/{self.hostel.id}/",
            {"location": "Hacked"},
            format="json",
        )
        self.assertIn(resp.status_code, [status.HTTP_403_FORBIDDEN])

    def test_tenant_cannot_view_non_matching_gender_hostel(self):
        female_hostel = HostelBlock.objects.create(
            name="Female Detail Block",
            location="Female Detail Lane",
            room_count=2,
            total_bedspaces=8,
            available_bedspaces=8,
            bedspace_price=1200.00,
            gender_policy="female",
            landlord=self.landlord,
        )
        self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.get(f"/api/hostel_block/{female_hostel.id}/")
        self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)


class LandlordHostelBlockListViewTests(BaseTestCase):
    def test_landlord_sees_own_hostels(self):
        self.auth_as("landlord@test.com", "LandlordPass123!")
        resp = self.client.get("/api/my_hostel_blocks/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(resp.data), 1)

    def test_tenant_sees_no_hostels(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.get("/api/my_hostel_blocks/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(resp.data), 0)


# =============================================================================
# WISHLIST
# =============================================================================
class WishlistViewTests(BaseTestCase):
    def test_add_to_wishlist(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.post(
            "/api/wishlist/add/", {"block_id": self.hostel.id}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)

    def test_add_duplicate_returns_200(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        self.client.post("/api/wishlist/add/", {"block_id": self.hostel.id}, format="json")
        resp = self.client.post(
            "/api/wishlist/add/", {"block_id": self.hostel.id}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

    def test_list_wishlist(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        self.client.post("/api/wishlist/add/", {"block_id": self.hostel.id}, format="json")
        resp = self.client.get("/api/wishlist/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(resp.data), 1)
        self.assertTrue(resp.data[0]["is_in_wishlist"])

    def test_remove_from_wishlist(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        self.client.post("/api/wishlist/add/", {"block_id": self.hostel.id}, format="json")
        resp = self.client.post(
            "/api/wishlist/remove/", {"block_id": self.hostel.id}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        resp = self.client.get("/api/wishlist/")
        self.assertEqual(len(resp.data), 0)

    def test_wishlist_unauthenticated(self):
        resp = self.client.get("/api/wishlist/")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_cannot_add_non_matching_gender_hostel_to_wishlist(self):
        female_hostel = HostelBlock.objects.create(
            name="Female Wishlist Block",
            location="Wishlist Lane",
            room_count=2,
            total_bedspaces=6,
            available_bedspaces=6,
            bedspace_price=1100.00,
            gender_policy="female",
            landlord=self.landlord,
        )
        self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.post(
            "/api/wishlist/add/", {"block_id": female_hostel.id}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_wishlist_list_hides_non_matching_gender_hostels(self):
        female_hostel = HostelBlock.objects.create(
            name="Female Hidden Block",
            location="Hidden Lane",
            room_count=2,
            total_bedspaces=6,
            available_bedspaces=6,
            bedspace_price=1100.00,
            gender_policy="female",
            landlord=self.landlord,
        )
        self.auth_as("tenant@test.com", "TenantPass123!")

        # Force insert incompatible wishlist item to validate list-side filtering
        Wishlist.objects.create(user=self.tenant, block=female_hostel)

        resp = self.client.get("/api/wishlist/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        names = {row["name"] for row in resp.data}
        self.assertNotIn("Female Hidden Block", names)


# =============================================================================
# USER PROFILE
# =============================================================================
class UserProfileViewTests(BaseTestCase):
    def test_get_profile(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.get("/api/profile/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["email"], "tenant@test.com")
        self.assertIn("applications", resp.data)
        self.assertIn("hostel", resp.data)

    def test_update_profile_name(self):
        self.auth_as("tenant@test.com", "TenantPass123!")
        resp = self.client.patch(
            "/api/profile/", {"name": "Updated Name"}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.tenant.refresh_from_db()
        self.assertEqual(self.tenant.name, "Updated Name")


# =============================================================================
# ONBOARDING OPTIONS
# =============================================================================
class OnboardingOptionsViewTests(BaseTestCase):
    def test_onboarding_options(self):
        resp = self.client.get("/onboarding/options/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn("roles", resp.data)
        self.assertIn("student", resp.data["roles"])
        self.assertIn("SuperAdmin", resp.data["roles"])