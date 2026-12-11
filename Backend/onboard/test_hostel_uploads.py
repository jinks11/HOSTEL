from decimal import Decimal
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from PIL import Image
from rest_framework.test import APITestCase

from onboard.models import HostelBlock


class HostelUploadTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.landlord = get_user_model().objects.create_user(
            'uploads-landlord@example.test', name='Upload Landlord', role='SuperAdmin',
        )
        cls.tenant = get_user_model().objects.create_user('uploads-tenant@example.test', name='Upload Tenant')

    def setUp(self):
        self.client.force_authenticate(self.landlord)

    def hostel_data(self):
        return {
            'name': 'Example Hostel',
            'location': 'Example Road, Lusaka',
            'room_count': 2,
            'total_bedspaces': 6,
            'bedspace_price': '900.50',
            'gender_policy': 'co',
        }

    def upload_image(self, filename):
        with BytesIO() as data:
            Image.new('RGB', (32, 24), 'blue').save(data, format='PNG')
            return SimpleUploadedFile(filename, data.getvalue(), content_type='image/png')

    def test_create_hostel_links_an_existing_caretaker(self):
        for email in ('missing-caretaker@example.test', self.landlord.email):
            response = self.client.post('/api/hostel_blocks/create/', {
                **self.hostel_data(), 'caretaker_email': email,
            }, format='multipart')
            self.assertEqual(response.status_code, 400, response.data)
            self.assertIn('caretaker_email', response.data)
            self.assertFalse(HostelBlock.objects.exists())

        response = self.client.post('/api/hostel_blocks/create/', {
            **self.hostel_data(), 'caretaker_email': self.tenant.email.upper(),
        }, format='multipart')
        self.assertEqual(response.status_code, 201, response.data)
        block = HostelBlock.objects.get(pk=response.data['id'])
        self.assertEqual(block.caretaker_id, self.tenant.pk)
        self.assertNotIn('caretaker_email', response.data)
        self.client.force_authenticate(self.tenant)
        dashboard = self.client.get('/api/caretaker/dashboard/')
        self.assertEqual([hostel['id'] for hostel in dashboard.data['hostels']], [block.pk])

    def test_multipart_hostel_saves_photos_and_document(self):
        with TemporaryDirectory() as folder, override_settings(MEDIA_ROOT=folder):
            response = self.client.post('/api/hostel_blocks/create/', {
                **self.hostel_data(),
                'uploaded_images': [self.upload_image(f'photo-{index}.png') for index in range(5)],
                'proof_of_ownership': self.upload_image('ownership.png'),
            }, format='multipart')
            self.assertEqual(response.status_code, 201, response.data)

            block = HostelBlock.objects.get(pk=response.data['id'])
            self.assertIsNone(block.latitude)
            self.assertIsNone(block.longitude)
            self.assertEqual(block.available_bedspaces, 6)
            self.assertEqual(block.bedspace_price, Decimal('900.50'))
            self.assertEqual(len(block.hostel_images), 5)
            self.assertEqual(len(set(block.hostel_images)), 5)
            for image in block.hostel_images:
                self.assertTrue(image.startswith('/media/hostel_photos/'))
                self.assertTrue((Path(folder) / image.removeprefix('/media/')).is_file())
            self.assertTrue(Path(block.proof_of_ownership.path).is_file())

            self.client.force_authenticate(self.tenant)
            detail = self.client.get(f'/api/hostel_block/{block.pk}/')
            self.assertEqual(detail.status_code, 200, detail.data)
            self.assertEqual(detail.data['hostel_images'], response.data['hostel_images'])
            self.assertNotIn('proof_of_ownership', detail.data)
            self.client.force_authenticate(user=None)
            listing = self.client.get('/api/hostel_blocks/')
            self.assertEqual(listing.data[0]['hostel_images'], detail.data['hostel_images'])

    @override_settings(DEBUG=False)
    def test_public_listing_rebases_legacy_links_and_serves_uploaded_photos(self):
        with TemporaryDirectory() as folder, override_settings(MEDIA_ROOT=folder):
            photo = self.upload_image('legacy.png')
            photo_bytes = photo.read()
            photo_folder = Path(folder) / 'hostel_photos'
            photo_folder.mkdir()
            (photo_folder / photo.name).write_bytes(photo_bytes)
            created = self.client.post('/api/hostel_blocks/create/', {
                **self.hostel_data(),
                'hostel_images': [
                    'http://127.0.0.1:8001/media/hostel_photos/legacy.png',
                    'https://images.example.test/media/hostel_photos/remote.png',
                    '/media/hostel_photos/third.png',
                    '/media/hostel_photos/fourth.png',
                    '/media/hostel_photos/fifth.png',
                ],
            }, format='json')
            self.assertEqual(created.status_code, 201, created.data)

            self.client.force_authenticate(user=None)
            listing = self.client.get('/api/hostel_blocks/', secure=True)
            images = listing.data[0]['hostel_images']
            self.assertEqual(images[:3], [
                'https://testserver/media/hostel_photos/legacy.png',
                'https://images.example.test/media/hostel_photos/remote.png',
                'https://testserver/media/hostel_photos/third.png',
            ])

            image = self.client.get('/media/hostel_photos/legacy.png', secure=True)
            self.assertEqual(image.status_code, 200)
            self.assertEqual(image['Content-Type'], 'image/png')
            self.assertEqual(b''.join(image.streaming_content), photo_bytes)
            self.assertEqual(self.client.get('/media/hostel_photos/missing.png').status_code, 404)

    def test_too_few_photos_are_rejected_before_storing_files(self):
        with TemporaryDirectory() as folder, override_settings(MEDIA_ROOT=folder):
            response = self.client.post('/api/hostel_blocks/create/', {
                **self.hostel_data(),
                'uploaded_images': [self.upload_image('one-photo.png')],
            }, format='multipart')
            self.assertEqual(response.status_code, 400, response.data)
            self.assertIn('uploaded_images', response.data)
            self.assertFalse(HostelBlock.objects.exists())
            self.assertFalse(any(Path(folder).iterdir()))

    def test_optional_coordinates_can_be_set_and_cleared(self):
        data = {**self.hostel_data(), 'latitude': '0.000000', 'longitude': '28.283301'}
        created = self.client.post('/api/hostel_blocks/create/', data, format='multipart')
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(created.data['latitude'], '0.000000')
        self.assertEqual(created.data['longitude'], '28.283301')
        detail = f"/api/hostel_block/{created.data['id']}/"
        response = self.client.get(detail)
        self.assertEqual(response.data['longitude'], '28.283301')
        response = self.client.patch(detail, {'latitude': '-15.412345'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['latitude'], '-15.412345')
        self.assertEqual(response.data['longitude'], '28.283301')
        response = self.client.patch(detail, {'latitude': None, 'longitude': None}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertIsNone(response.data['latitude'])
        self.assertIsNone(response.data['longitude'])

    def test_create_rejects_partial_and_out_of_range_coordinates(self):
        for coordinates in (
            {'latitude': '-15.41'},
            {'latitude': '-91', 'longitude': '28'},
            {'latitude': '-15', 'longitude': '181'},
        ):
            with self.subTest(coordinates=coordinates):
                response = self.client.post(
                    '/api/hostel_blocks/create/', {**self.hostel_data(), **coordinates}, format='json',
                )
                self.assertEqual(response.status_code, 400, response.data)
        self.assertFalse(HostelBlock.objects.exists())

    def test_existing_photo_url_payloads_still_work(self):
        urls = [f'https://example.test/photo-{index}.jpg' for index in range(5)]
        response = self.client.post('/api/hostel_blocks/create/', {
            **self.hostel_data(),
            'hostel_images': urls,
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['hostel_images'], urls)
