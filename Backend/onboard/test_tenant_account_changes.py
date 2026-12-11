from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken


class TenantAccountChangesTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        users = get_user_model().objects
        cls.tenant = users.create_user('tenant@example.test', name='Tenant', nrc_number='123456/78/9')
        cls.landlord = users.create_user(
            'landlord@example.test', name='Landlord', role='SuperAdmin', nrc_number='654321/45/6',
        )

    def test_school_information_is_optional_at_registration(self):
        options = self.client.get('/api/onboarding/options/')
        self.assertEqual(options.status_code, 200)
        tenant_options = options.data['roles']['student']
        for field in ('university', 'study_program', 'studentid'):
            self.assertIn(field, tenant_options['optional_fields'])
            self.assertNotIn(field, tenant_options['required_fields'])

        response = self.client.post('/api/register/tenant/', {
            'name': 'Tenant Without School',
            'email': 'no-school@example.test',
            'password': 'UniqueTenantPassword-97',
            'password2': 'UniqueTenantPassword-97',
        }, format='multipart')
        self.assertEqual(response.status_code, 201, response.data)
        user = get_user_model().objects.get(email='no-school@example.test')
        self.assertFalse(user.university)
        self.assertFalse(user.study_program)
        self.assertFalse(user.studentid)

    def test_logout_revokes_refresh_without_an_access_token_and_is_repeatable(self):
        refresh = str(RefreshToken.for_user(self.tenant))
        for _ in range(2):
            response = self.client.post(
                '/api/auth/logout/', {'refresh': refresh}, format='json',
                HTTP_AUTHORIZATION='Bearer expired-access-token',
            )
            self.assertEqual(response.status_code, 200, response.data)

        response = self.client.post('/api/token/refresh/', {'refresh': refresh}, format='json')
        self.assertEqual(response.status_code, 401, response.data)

        other_refresh = RefreshToken.for_user(self.landlord)
        response = self.client.post(
            '/api/auth/logout/', {'refresh': str(other_refresh.access_token)}, format='json',
        )
        self.assertEqual(response.status_code, 401, response.data)
        response = self.client.post('/api/token/refresh/', {'refresh': str(other_refresh)}, format='json')
        self.assertEqual(response.status_code, 200, response.data)

    def test_update_preserves_role_and_allows_contact_changes(self):
        self.client.force_authenticate(self.tenant)
        response = self.client.patch('/api/profile/', {'role': 'SuperAdmin', 'phone': '0976123456'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.tenant.refresh_from_db()
        self.assertEqual(self.tenant.role, 'student')
        self.assertEqual(self.tenant.phone, '0976123456')

    def test_birth_date_can_be_set_preserved_and_cleared_by_profile_form(self):
        self.client.force_authenticate(self.tenant)
        for payload, status_code, expected in (
            ({'dob': '2000-02-29'}, 200, '2000-02-29'),
            ({'phone': '0976123456'}, 200, '2000-02-29'),
            ({'dob': '2001-02-29'}, 400, '2000-02-29'),
            ({'dob': ''}, 200, None),
        ):
            with self.subTest(payload=payload):
                response = self.client.patch('/api/profile/', payload, format='multipart')
                self.assertEqual(response.status_code, status_code, response.data)
                self.tenant.refresh_from_db()
                saved = self.tenant.dob.isoformat() if self.tenant.dob else None
                self.assertEqual(saved, expected)

    def test_existing_nrc_cannot_be_changed_or_removed_via_profile(self):
        for user in (self.tenant, self.landlord):
            self.client.force_authenticate(user)
            for change in ({'nrc': '111222/33/4'}, {'nrc_number': None}, {'nrc_number': ''}):
                original = user.nrc_number
                response = self.client.patch('/api/profile/', change, format='json')
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn('nrc_number', response.data)
                user.refresh_from_db()
                self.assertEqual(user.nrc_number, original)

    def test_missing_nrc_can_be_added_without_reusing_another_accounts_number(self):
        user = get_user_model().objects.create_user('older@example.test', name='Existing Tenant')
        self.client.force_authenticate(user)
        response = self.client.patch('/api/profile/', {'nrc_number': self.tenant.nrc_number}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        response = self.client.patch('/api/profile/', {'nrc_number': '111222/33/4'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        user.refresh_from_db()
        self.assertEqual(user.nrc_number, '111222/33/4')

    def test_email_change_requires_password_and_invalidates_recovery_codes(self):
        password = 'TestPassword762!'
        self.tenant.set_password(password)
        self.tenant.save(update_fields=['password'])
        reset, _ = self.tenant.password_reset_codes.model.generate_for_user(self.tenant)
        self.client.force_authenticate(self.tenant)
        update = {'email': 'new@example.test'}

        response = self.client.patch('/api/profile/', update, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('current_password', response.data)

        response = self.client.patch('/api/profile/', {**update, 'current_password': password}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('current_password', response.data)
        self.tenant.refresh_from_db()
        reset.refresh_from_db()
        self.assertEqual(self.tenant.email, update['email'])
        self.assertTrue(reset.used)
