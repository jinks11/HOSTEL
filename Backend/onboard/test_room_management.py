from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apply.models import Application, Contract, Notification, STATUS_MOVED_OUT, STATUS_OFFERED, STATUS_PAID
from onboard.models import Bedspace, HostelBlock, Room


class RoomManagementTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        users = get_user_model().objects
        cls.owner = users.create_user('owner@example.test', name='Owner', role='SuperAdmin')
        cls.caretaker = users.create_user('caretaker@example.test', name='Caretaker')
        cls.tenant = users.create_user('tenant@example.test', name='Tenant')
        cls.other = users.create_user('other@example.test', name='Other tenant')
        cls.block = HostelBlock.objects.create(
            name='Hostel', landlord=cls.owner, room_count=1, total_bedspaces=2, bedspace_price=100,
        )
        cls.application = Application.objects.create(block=cls.block, applicant=cls.tenant, status=STATUS_PAID)
        cls.other_application = Application.objects.create(block=cls.block, applicant=cls.other, status=STATUS_PAID)
        cls.url = f'/api/room-management/{cls.block.pk}/'

    def make_room(self):
        response = self.client.post(f'{self.url}rooms/', {'label': 'A', 'bed_count': 2}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        detail = self.client.get(self.url)
        self.assertEqual(detail.status_code, 200, detail.data)

        return detail.data['rooms'][0]

    def test_caretaker_is_scoped_to_their_hostel_and_cannot_change_access(self):
        self.client.force_authenticate(self.caretaker)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.client.force_authenticate(self.owner)
        response = self.client.patch(self.url, {'email': self.caretaker.email}, format='json')
        self.assertEqual(response.status_code, 204, response.data)
        self.client.force_authenticate(self.caretaker)
        self.assertEqual(self.client.get('/api/room-management/').data, [{'id': self.block.pk, 'name': self.block.name}])
        self.assertTrue(self.client.get('/api/profile/').data['can_manage_rooms'])
        self.assertEqual(self.client.patch(self.url, {'email': None}, format='json').status_code, 404)
        self.make_room()
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.patch(self.url, {'email': None}, format='json').status_code, 204)
        self.client.force_authenticate(self.caretaker)
        self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_assignment_can_move_and_release_without_changing_availability(self):
        self.client.force_authenticate(self.owner)
        room = self.make_room()
        first, second = room['beds']
        assign = f'{self.url}assignments/{self.application.pk}/'
        competing = f'{self.url}assignments/{self.other_application.pk}/'
        for bed in (first, second):
            response = self.client.put(assign, {'bedspace_id': bed['id']}, format='json')
            self.assertEqual(response.status_code, 204, response.data)
        self.application.refresh_from_db()
        self.assertEqual(self.application.bedspace_id, second['id'])
        response = self.client.put(competing, {'bedspace_id': second['id']}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        response = self.client.delete(f"{self.url}rooms/{room['id']}/")
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.block.open_bedspaces, 0)
        before = self.client.get(self.url)
        self.assertEqual((before.data['available_bedspaces'], before.data['occupied_bedspaces']), (0, 2))
        self.assertIn('no-store', before['Cache-Control'])

        self.client.force_authenticate(self.tenant)
        record = self.client.get('/apply/my-applications/').data[0]
        self.assertEqual((record['assigned_room'], record['assigned_bed']), ('A', second['label']))
        self.assertEqual(self.client.get(self.url).status_code, 404)

        self.application.leave_hostel()
        self.application.refresh_from_db()
        self.assertIsNone(self.application.bedspace_id)
        self.assertEqual(self.block.open_bedspaces, 1)
        self.client.force_authenticate(self.owner)
        after = self.client.get(self.url)
        self.assertEqual((after.data['available_bedspaces'], after.data['occupied_bedspaces']), (1, 1))
        self.assertEqual(self.client.put(competing, {'bedspace_id': second['id']}, format='json').status_code, 204)
        self.assertEqual(self.client.put(competing, {'bedspace_id': None}, format='json').status_code, 204)

    def test_capacity_changes_publish_vacancies_and_protect_active_offers(self):
        self.client.force_authenticate(self.owner)
        block_url = f'/api/hostel_block/{self.block.pk}/'
        result = self.client.patch(block_url, {'total_bedspaces': 4}, format='json')
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(self.client.get(self.url).data['available_bedspaces'], 2)
        self.assertEqual(self.client.get(block_url).data['available_bedspaces'], 2)
        public_listing = self.client.get('/api/hostel_blocks/').data[0]
        self.assertEqual((public_listing['available_bedspaces'], public_listing['has_vacancy']), (2, True))

        prospect = get_user_model().objects.create_user('prospect@example.test', name='Prospective tenant')
        offer = Application.objects.create(
            applicant=prospect, block=self.block, status=STATUS_OFFERED,
            accept_deadline=timezone.localdate() + timedelta(days=1),
        )
        managed = self.client.get(self.url).data
        self.assertEqual((managed['available_bedspaces'], managed['outstanding_offers']), (1, 1))
        self.assertTrue(managed['can_manage_capacity'])
        result = self.client.patch(block_url, {'total_bedspaces': 2}, format='json')
        self.assertEqual(result.status_code, 400, result.data)
        self.assertIn('total_bedspaces', result.data)

        Application.objects.filter(pk=offer.pk).update(accept_deadline=timezone.localdate() - timedelta(days=1))
        result = self.client.patch(block_url, {'total_bedspaces': 2}, format='json')
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(self.client.get(block_url).data['available_bedspaces'], 0)

        HostelBlock.objects.filter(pk=self.block.pk).update(caretaker=self.caretaker)
        self.client.force_authenticate(self.caretaker)
        self.assertFalse(self.client.get(self.url).data['can_manage_capacity'])
        denied = self.client.patch(block_url, {'total_bedspaces': 3}, format='json')
        self.assertEqual(denied.status_code, 403, denied.data)

    def test_roommate_alerts_only_reach_affected_residents_and_are_not_repeated(self):
        old_room = Room.objects.create(block=self.block, label='Old room')
        new_room = Room.objects.create(block=self.block, label='New room')
        self.application.bedspace = Bedspace.objects.create(room=old_room, label='1')
        self.application.save(update_fields=['bedspace'])
        self.other_application.bedspace = Bedspace.objects.create(room=old_room, label='2')
        self.other_application.save(update_fields=['bedspace'])

        users = get_user_model().objects
        resident = users.create_user('new-room@example.test', name='New roommate')
        opted_out = users.create_user('quiet-room@example.test', name='Opted out', in_app_notifications=False)
        for label, student in [('1', resident), ('2', opted_out)]:
            Application.objects.create(
                block=self.block, applicant=student, status=STATUS_PAID,
                bedspace=Bedspace.objects.create(room=new_room, label=label),
            )
        target = Bedspace.objects.create(room=new_room, label='3')
        same_room = Bedspace.objects.create(room=new_room, label='4')
        self.client.force_authenticate(self.owner)
        assign = f'{self.url}assignments/{self.application.pk}/'
        for bed in (target, target, same_room):
            self.assertEqual(self.client.put(assign, {'bedspace_id': bed.pk}, format='json').status_code, 204)

        alerts = Notification.objects.filter(title__startswith='Roommate update:')
        self.assertCountEqual(alerts.values_list('recipient_id', flat=True), [self.other.pk, resident.pk])
        self.assertIn('left your room', alerts.get(recipient=self.other).message)
        self.assertIn('assigned to your room', alerts.get(recipient=resident).message)
        move_out = f'{self.url}tenancies/{self.application.pk}/move-out/'
        for _ in range(2):
            self.assertEqual(self.client.post(move_out).status_code, 204)
        self.assertEqual(alerts.count(), 3)
        self.assertTrue(alerts.filter(recipient=resident, message__contains='moved out').exists())

    def test_rejects_capacity_overflow_and_unpaid_or_foreign_assignments(self):
        self.client.force_authenticate(self.owner)
        oversized = self.client.post(f'{self.url}rooms/', {'label': 'A', 'bed_count': 3}, format='json')
        self.assertEqual(oversized.status_code, 400, oversized.data)
        room = self.make_room()
        extra = self.client.post(f"{self.url}rooms/{room['id']}/beds/", {'label': '3'}, format='json')
        self.assertEqual(extra.status_code, 400, extra.data)
        resize = self.client.patch(f'/api/hostel_block/{self.block.pk}/', {'room_count': 0}, format='json')
        self.assertEqual(resize.status_code, 400, resize.data)
        unpaid = Application.objects.create(block=self.block, applicant=self.other)
        foreign = HostelBlock.objects.create(name='Other', landlord=self.owner, total_bedspaces=1, bedspace_price=100)
        foreign_paid = Application.objects.create(block=foreign, applicant=self.tenant, status=STATUS_PAID)
        for application in (unpaid, foreign_paid):
            response = self.client.put(
                f'{self.url}assignments/{application.pk}/', {'bedspace_id': room['beds'][0]['id']}, format='json',
            )
            self.assertEqual(response.status_code, 404, response.data)


    def test_caretaker_move_out_releases_one_bed_and_preserves_signed_contract(self):
        self.block.total_bedspaces = 40
        self.block.caretaker = self.caretaker
        self.block.save()
        self.other_application.delete()
        contract = Contract.objects.create(
            application=self.application, applicant_name='Tenant', immutable=True, payment_made=True,
        )
        self.client.force_authenticate(self.owner)
        room = self.make_room()
        bed = room['beds'][0]
        assignment = f'{self.url}assignments/{self.application.pk}/'
        self.assertEqual(self.client.put(assignment, {'bedspace_id': bed['id']}, format='json').status_code, 204)
        move_out = f'{self.url}tenancies/{self.application.pk}/move-out/'
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.post(move_out).status_code, 404)
        self.client.force_authenticate(self.tenant)
        listing = f'/api/hostel_block/{self.block.pk}/'
        self.assertEqual(self.client.get(listing).data['available_bedspaces'], 39)
        self.client.force_authenticate(self.caretaker)
        for _ in range(2):
            response = self.client.post(move_out)
            self.assertEqual(response.status_code, 204, response.data)
            self.assertEqual(self.block.open_bedspaces, 40)
        self.application.refresh_from_db()
        self.assertEqual(self.application.status, STATUS_MOVED_OUT)
        self.assertEqual(self.application.processed_by, self.caretaker)
        self.assertIsNone(self.application.bedspace_id)
        self.assertTrue(Contract.objects.filter(pk=contract.pk, immutable=True, payment_made=True).exists())
        self.client.force_authenticate(self.owner)
        landlord_list = self.client.get('/api/my_hostel_blocks/').data
        self.assertEqual(landlord_list[0]['available_bedspaces'], 40)
        self.client.force_authenticate(self.tenant)
        self.assertEqual(self.client.get(listing).data['available_bedspaces'], 40)
        response = self.client.post('/apply/apply/', {'block': self.block.pk}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertNotEqual(response.data['id'], self.application.pk)

    def test_renewal_is_owner_only_idempotent_and_preserves_the_original_term(self):
        self.block.caretaker = self.caretaker
        self.block.save(update_fields=['caretaker'])
        original_end = timezone.localdate() + timedelta(days=30)
        contract = Contract.objects.create(
            application=self.application, applicant_name='Tenant', immutable=True, payment_made=True,
            start_date=original_end - timedelta(days=30), end_date=original_end,
        )
        url = f'{self.url}tenancies/{self.application.pk}/renewals/'
        new_end = original_end + timedelta(days=30)
        payload = {'start_date': original_end.isoformat(), 'end_date': new_end.isoformat(), 'terms': 'Existing terms continue.'}
        self.client.force_authenticate(self.caretaker)
        self.assertEqual(self.client.post(url, payload, format='json').status_code, 404)
        self.client.force_authenticate(self.owner)
        invalid = {**payload, 'start_date': (original_end - timedelta(days=1)).isoformat()}
        self.assertEqual(self.client.post(url, invalid, format='json').status_code, 400)
        created = self.client.post(url, payload, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(self.client.post(url, payload, format='json').data, created.data)
        self.assertEqual(contract.renewals.count(), 1)
        contract.refresh_from_db()
        self.assertEqual(contract.end_date, original_end)
        self.assertEqual(self.block.open_bedspaces, 0)
        self.client.force_authenticate(self.tenant)
        application = self.client.get('/apply/my-applications/').data[0]
        self.assertEqual(application['renewals'][0]['terms'], payload['terms'])
