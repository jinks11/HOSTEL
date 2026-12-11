from django.test import TestCase
from django.urls import reverse
from django.core import mail
from django.utils import timezone
from django.conf import settings
from onboard.models import User, PasswordResetCode
from rest_framework.test import APIClient
import time

class AuthFlowTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.signup_url = reverse("register_tenant")
        self.login_url = reverse("token_obtain_pair")
        self.pw_reset_request_url = reverse("password_reset_request")
        self.pw_reset_confirm_url = reverse("password_reset_confirm")
        self.change_pw_url = reverse("password_change")

    def test_signup_and_password_hashed(self):
        data = {
            "email": "alice@example.com",
            "name": "Alice",
            "password": "Str0ngPass!2025",
            "password2": "Str0ngPass!2025",
            "role": "student",
            "university": "Test University",
            "dob": "2000-01-01",
            "gender": "female",
            "emergencyCont": "0700123456"
        }
        resp = self.client.post(self.signup_url, data, format='json')

        # DEBUG: Print the actual response to see what's wrong 

        self.assertEqual(resp.status_code, 201)
        user = User.objects.get(email="alice@example.com")
        self.assertTrue(user.check_password("Str0ngPass!2025"))
        # ensure raw password not stored
        self.assertNotEqual(user.password, "Str0ngPass!2025")

    def test_password_change_requires_old_password(self):
        u = User.objects.create_user(
            email="bob@example.com", 
            password = "Initial1!")
        self.client.force_authenticate(user=u)
        resp = self.client.post(self.change_pw_url, {
            "old_password": "WrongOld1!",
            "new_password": "NewStrong1!",
            "confirm_password": "NewStrong1!"
        }, format='json')
        self.assertEqual(resp.status_code, 400)
        resp = self.client.post(self.change_pw_url, {
            "old_password": "Initial1!",
            "new_password": "NewStrong1!",
            "confirm_password": "NewStrong1!"
        }, format='json')
        self.assertEqual(resp.status_code, 200)
        u.refresh_from_db()
        self.assertTrue(u.check_password("NewStrong1!"))

    def test_password_reset_flow_by_code(self):
        u = User.objects.create_user(
            email="charlie@example.com",
            password = "Orig1")
        # Request password reset
        resp = self.client.post(self.pw_reset_request_url, {
            "email": "charlie@example.com"}, format='json')
        self.assertEqual(resp.status_code, 200)
        # Check email sent (locmem backend)
        self.assertTrue(len(mail.outbox) >= 1)
        # Find created reset code
        pr = PasswordResetCode.objects.filter(user=u).first()
        self.assertIsNotNone(pr)
        code = mail.outbox[-1].body.splitlines()[0].rsplit(' ', 1)[-1]
        self.assertNotEqual(pr.code, code)
        self.assertTrue(pr.matches(code))
        # Confirm password reset with code
        resp = self.client.post(self.pw_reset_confirm_url, {
            "email": "charlie@example.com",
            "code": code,
            "new_password": "Reset1Pass!",
            "confirm_password": "Reset1Pass!"}, format='json')
        self.assertEqual(resp.status_code, 200)
        u.refresh_from_db()
        self.assertTrue(u.check_password("Reset1Pass!"))
        # Code should be marked used
        pr.refresh_from_db()
        self.assertTrue(pr.used)

    def test_expired_or_reused_code_rejected(self):
        u = User.objects.create_user(
            email="d@example.com", password="Orig1!")
        _, code = PasswordResetCode.generate_for_user(u, ttl_minutes=0)  # immediate expiry
        resp = self.client.post(self.pw_reset_confirm_url, {
            "email": "d@example.com",
            "code": code,
            "new_password": "StrongPass1!",
            "confirm_password": "StrongPass1!"}, format='json')
        
        # DEBG: Print the actual response to see what's wrong

        self.assertEqual(resp.status_code, 400)
        # create valid the reuse
        _, code = PasswordResetCode.generate_for_user(u)
        resp = self.client.post(self.pw_reset_confirm_url, {
            "email": "d@example.com",
            "code": code,
            "new_password": "GoodPass1!",
            "confirm_password": "GoodPass1!"}, format='json')
        self.assertEqual(resp.status_code, 200)
        # Try to reuse
        resp = self.client.post(self.pw_reset_confirm_url, {
            "email": "d@example.com",
            "code": code,
            "new_password": "NopePass1!",
            "confirm_password": "NopePass1!"}, format='json')
        self.assertEqual(resp.status_code, 400)