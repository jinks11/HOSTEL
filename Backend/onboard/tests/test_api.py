from django.urls import reverse
from rest_framework.test import APITestCase
from rest_framework import status
from ..models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from .test_image_validator import make_png_bytes

class UserRegistrationTests(APITestCase):
    def test_user_signup(self):
        url = reverse('register_tenant')
        data = {
            "email": "testuser@example.com",
            "name": "Test User",
            "password": "testpassword",
            "confirm_password": "testpassword",
            "role": "student",
            "university": "Test University",
            "studentid": SimpleUploadedFile("studentid.png", make_png_bytes(), content_type="image/png")
        }
        response = self.client.post(url, data, format='multipart')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertTrue(User.objects.filter(email="testuser@example.com").exists())

    def test_landlord_group_assignment(self):
        url = reverse('register_landlord')
        data = {
            "email": "landlord@example.com",
            "name": "Landlord User",
            "password": "landlordpassword",
            "confirm_password": "landlordpassword",
            "role": "SuperAdmin",
            "nrc_number": "123456/78/9",
            "phone": "0971234567",
            "landlord_signature": SimpleUploadedFile("signature.png", make_png_bytes(), content_type="image/png"),
        }
        response = self.client.post(url, data, format='multipart')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        user = User.objects.get(email="landlord@example.com")
        self.assertTrue(user.groups.filter(name='Landlord').exists())