from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apply.models import Application, Contract, STATUS_CANCELLED, STATUS_PAID
from onboard.models import HostelBlock, HostelReview


class HostelReviewTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        users = get_user_model().objects
        cls.landlord = users.create_user('landlord-reviews@example.test', name='Landlord', role='SuperAdmin')
        cls.tenant = users.create_user('tenant-reviews@example.test', name='Private Tenant')
        cls.other = users.create_user('other-reviews@example.test', name='Other Tenant')
        cls.block = HostelBlock.objects.create(
            name='Hostel', landlord=cls.landlord, total_bedspaces=5, bedspace_price=100,
        )
        cls.path = f'/api/hostel_block/{cls.block.pk}/reviews/'

    def test_only_tenants_who_paid_for_this_property_can_review(self):
        for user in (None, self.tenant, self.landlord):
            self.client.force_authenticate(user)
            self.assertEqual(self.client.put(self.path, {'rating': 5}, format='json').status_code, 403)

        application = Application.objects.create(block=self.block, applicant=self.tenant)
        self.client.force_authenticate(self.tenant)
        self.assertEqual(self.client.put(self.path, {'rating': 5}, format='json').status_code, 403)
        other_block = HostelBlock.objects.create(
            name='Other', landlord=self.landlord, total_bedspaces=2, bedspace_price=100,
        )
        Application.objects.create(block=other_block, applicant=self.tenant, status=STATUS_PAID)
        self.assertEqual(self.client.put(self.path, {'rating': 5}, format='json').status_code, 403)

        Application.objects.filter(pk=application.pk).update(status=STATUS_CANCELLED)
        Contract.objects.create(application_id=application.pk, immutable=True, payment_made=True)
        self.assertEqual(self.client.put(self.path, {'rating': 5}, format='json').status_code, 201)

    def test_create_edit_list_and_delete_review_and_keep_availability(self):
        Application.objects.create(block=self.block, applicant=self.tenant, status=STATUS_PAID)
        Application.objects.create(block=self.block, applicant=self.other, status=STATUS_PAID)
        self.client.force_authenticate(self.tenant)
        for invalid in ({'rating': 0}, {'rating': 6}, {'rating': 3, 'comment': 'x' * 1001}):
            self.assertEqual(self.client.put(self.path, invalid, format='json').status_code, 400)
        first = self.client.put(self.path, {'rating': 5, 'comment': 'Quiet location.'}, format='json')
        self.assertEqual(first.status_code, 201, first.data)
        edit = self.client.put(self.path, {'rating': 4, 'comment': 'Updated.'}, format='json')
        self.assertEqual(edit.status_code, 200, edit.data)
        self.assertEqual(edit.data['id'], first.data['id'])
        self.assertEqual(HostelReview.objects.filter(block=self.block, tenant=self.tenant).count(), 1)
        self.assertEqual(self.client.get(self.path).data['own_review']['comment'], 'Updated.')

        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.put(self.path, {'rating': 3}, format='json').status_code, 201)
        for path in ('/api/hostel_blocks/', f'/api/hostel_block/{self.block.pk}/'):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200, response.data)
            row = response.data if isinstance(response.data, dict) else response.data[0]
            self.assertEqual((row['rating'], row['review_count'], row['available_bedspaces']), (3.5, 2, 3))

        self.client.force_authenticate(None)
        public = self.client.get(self.path).data
        self.assertIsNone(public['own_review'])
        self.assertFalse(public['can_review'])
        self.assertEqual(public['review_count'], 2)
        self.assertEqual(set(public['results'][0]), {'id', 'rating', 'comment', 'created_at', 'updated_at'})

        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.delete(self.path).status_code, 204)
        summary = self.client.get(self.path).data
        self.assertEqual((summary['rating'], summary['review_count']), (4, 1))
        self.assertEqual(summary['results'][0]['id'], first.data['id'])
