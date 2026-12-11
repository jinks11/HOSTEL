from django.contrib.auth import get_user_model
from django.core import mail
from django.test import override_settings
from rest_framework.test import APITestCase

from apply.models import Application, Notification, STATUS_PAID, STATUS_PENDING
from apply.services.notification import send_notification
from onboard.models import Bedspace, HostelBlock, Room
from reports.models import DamageReport


@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class CaretakerAndPreferencesTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        users = get_user_model().objects
        cls.owner = users.create_user('owner-settings@example.test', name='Owner', role='SuperAdmin')
        cls.caretaker = users.create_user('caretaker-settings@example.test', name='Caretaker')
        cls.tenant = users.create_user('tenant-settings@example.test', name='Tenant')
        cls.other = users.create_user('other-settings@example.test', name='Other')
        cls.hostel = HostelBlock.objects.create(
            name='Assigned Hostel', landlord=cls.owner, caretaker=cls.caretaker, total_bedspaces=5, bedspace_price=200,
        )
        cls.foreign_hostel = HostelBlock.objects.create(
            name='Other Hostel', landlord=cls.owner, total_bedspaces=5, bedspace_price=200,
        )
        for room in ('A', 'B'):
            Room.objects.create(block=cls.hostel, label=room)
        Application.objects.create(block=cls.hostel, applicant=cls.tenant, status=STATUS_PAID)
        Application.objects.create(block=cls.hostel, applicant=cls.other)
        Application.objects.create(block=cls.foreign_hostel, applicant=cls.other, status=STATUS_PAID)
        cls.root = f'/api/caretaker/hostels/{cls.hostel.pk}/'

    def test_dashboard_and_maintenance_are_limited_to_the_assigned_property(self):
        for hostel in (self.hostel, self.foreign_hostel, None):
            DamageReport.objects.create(
                hostel=hostel, tenantID=self.tenant, landlordID=self.owner,
                location='Bathroom', description='Leaking pipe.',
            )
        self.client.force_authenticate(self.caretaker)
        dashboard = self.client.get('/api/caretaker/dashboard/')
        self.assertEqual(dashboard.status_code, 200, dashboard.data)
        self.assertEqual([row['id'] for row in dashboard.data['hostels']], [self.hostel.pk])
        self.assertEqual(dashboard.data['tenants'], 1)
        self.assertEqual(dashboard.data['rooms'], 2)
        self.assertEqual(dashboard.data['pending_applications'], 1)
        self.assertEqual(dashboard.data['active_maintenance'], 1)
        self.assertEqual(self.client.get(f'/api/caretaker/hostels/{self.foreign_hostel.pk}/maintenance/').status_code, 404)
        reports = self.client.get(f'{self.root}maintenance/').data
        self.assertEqual(len(reports), 1)
        report_url = f"{self.root}maintenance/{reports[0]['id']}/"
        resolve = self.client.patch(report_url, {'status': 'resolved'}, format='json')
        self.assertEqual(resolve.status_code, 400)
        for status in ('in_progress', 'resolved', 'resolved'):
            response = self.client.patch(report_url, {'status': status, 'note': 'Pipe work.'}, format='json')
            self.assertEqual(response.status_code, 204, response.data)
        self.assertEqual(DamageReport.objects.get(pk=reports[0]['id']).status, 'resolved')
        self.assertEqual(Notification.objects.filter(recipient=self.tenant, notification_type='damage_report_updated').count(), 2)

    def test_room_occupancy_covers_assigned_hostels_and_refreshes_after_assignment_changes(self):
        second = HostelBlock.objects.create(
            name='Second assigned hostel', landlord=self.owner, caretaker=self.caretaker, total_bedspaces=2,
        )
        occupied_room = self.hostel.rooms.get(label='A')
        empty_room = self.hostel.rooms.get(label='B')
        open_room = Room.objects.create(block=second, label='C')
        occupied = Bedspace.objects.create(room=occupied_room, label='1')
        Bedspace.objects.create(room=open_room, label='1')
        application = Application.objects.get(block=self.hostel, status=STATUS_PAID)
        application.bedspace = occupied
        application.save(update_fields=['bedspace'])

        self.client.force_authenticate(self.caretaker)
        url = '/api/caretaker/occupancy/'
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertIn('no-store', response['Cache-Control'])
        self.assertEqual([block['id'] for block in response.data], [self.hostel.pk, second.pk])
        first, second_row = response.data
        self.assertEqual(first['available_bedspaces'], 4)
        self.assertEqual(first['paid_bookings'], 1)
        self.assertEqual(first['rooms'], [
            {'id': occupied_room.pk, 'label': 'A', 'configured_beds': 1, 'occupied_beds': 1, 'vacant_beds': 0},
            {'id': empty_room.pk, 'label': 'B', 'configured_beds': 0, 'occupied_beds': 0, 'vacant_beds': 0},
        ])
        self.assertEqual(second_row['rooms'][0]['vacant_beds'], 1)

        assignment_url = f'/api/room-management/{self.hostel.pk}/assignments/{application.pk}/'
        self.assertEqual(self.client.put(assignment_url, {'bedspace_id': None}, format='json').status_code, 204)
        unassigned = self.client.get(url).data[0]
        self.assertEqual(unassigned['rooms'][0]['vacant_beds'], 1)
        self.assertEqual(unassigned['available_bedspaces'], 4)

        move_out = f'/api/room-management/{self.hostel.pk}/tenancies/{application.pk}/move-out/'
        self.assertEqual(self.client.post(move_out).status_code, 204)
        self.assertEqual(self.client.get(url).data[0]['available_bedspaces'], 5)

        self.client.force_authenticate(self.tenant)
        self.assertEqual(self.client.get(url).data, [])

    def test_caretaker_recommendation_is_scoped_advisory_and_visible_to_landlord(self):
        application = Application.objects.get(block=self.hostel, status=STATUS_PENDING)
        foreign_application = Application.objects.get(block=self.foreign_hostel)
        list_url = '/api/caretaker/applications/'
        recommendation_url = f'{list_url}{application.pk}/recommend/'
        payload = {'recommendation': 'approve', 'reason': 'Confirmed availability with the student.'}

        self.client.force_authenticate(self.caretaker)
        listing = self.client.get(list_url, {'block_id': self.hostel.pk, 'status': STATUS_PENDING})
        self.assertEqual([item['id'] for item in listing.data], [application.pk])
        self.assertEqual(self.client.get(list_url, {'block_id': self.foreign_hostel.pk}).data, [])
        self.assertEqual(self.client.post(f'{list_url}{foreign_application.pk}/recommend/', payload).status_code, 404)
        response = self.client.post(recommendation_url, payload, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(self.client.post(recommendation_url, payload, format='json').status_code, 200)
        notices = Notification.objects.filter(recipient=self.owner, related_application=application, notification_type='announcement')
        self.assertEqual(notices.count(), 1)
        listing = self.client.get(list_url, {'block_id': self.hostel.pk, 'status': STATUS_PENDING})
        self.assertTrue(listing.data[0]['recommendations'][0]['is_yours'])
        updated = self.client.post(recommendation_url, {'recommendation': 'reject'}, format='json')
        self.assertEqual(updated.status_code, 200, updated.data)
        self.assertEqual(updated.data['reason'], '')
        self.assertEqual(application.caretaker_recommendations.count(), 1)
        application.refresh_from_db()
        self.assertEqual(application.status, STATUS_PENDING)

        self.client.force_authenticate(self.owner)
        response = self.client.get('/apply/landlord/applications/', {'block_id': self.hostel.pk, 'status': STATUS_PENDING})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data[0]['recommendations'][0]['recommendation'], 'reject')
        self.assertEqual(response.data[0]['recommendations'][0]['caretaker_name'], self.caretaker.name)

        self.client.force_authenticate(self.caretaker)
        paid = Application.objects.get(block=self.hostel, status=STATUS_PAID)
        self.assertEqual(self.client.post(f'{list_url}{paid.pk}/recommend/', payload).status_code, 409)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.post(recommendation_url, payload).status_code, 404)

    def test_caretaker_can_report_a_fault_only_at_an_assigned_hostel(self):
        self.client.force_authenticate(self.caretaker)
        data = {'location': 'Hallway', 'description': 'Ceiling light is out.', 'priority': 'high'}
        outside = self.client.post(f'/api/caretaker/hostels/{self.foreign_hostel.pk}/maintenance/', data, format='json')
        self.assertEqual(outside.status_code, 404, outside.data)
        response = self.client.post(f'{self.root}maintenance/', data, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        report = DamageReport.objects.get(pk=response.data['id'])
        self.assertEqual((report.hostel_id, report.tenantID_id, report.landlordID_id),
                         (self.hostel.pk, self.caretaker.pk, self.owner.pk))
        self.assertEqual(report.status, DamageReport.Status.PENDING)
        self.assertTrue(Notification.objects.filter(
            recipient=self.owner, related_hostel=self.hostel, title='Caretaker reported a fault',
        ).exists())

    def test_announcement_only_reaches_paid_residents_with_in_app_enabled(self):
        self.client.force_authenticate(self.caretaker)
        url = f'{self.root}announcements/'
        response = self.client.post(url, {'title': 'Water outage', 'message': 'Water will return at noon.'}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(self.client.get(url).data[0]['title'], 'Water outage')
        self.assertEqual(
            list(Notification.objects.filter(notification_type='announcement').values_list('recipient_id', flat=True)),
            [self.tenant.pk],
        )
        self.client.force_authenticate(self.tenant)
        path = '/api/profile/notification-preferences/'
        self.assertEqual(self.client.patch(path, {'in_app_notifications': False}, format='json').status_code, 200)
        self.client.force_authenticate(self.caretaker)
        self.assertEqual(self.client.post(url, {'title': 'Update', 'message': 'Water is back.'}, format='json').status_code, 201)
        self.assertEqual(Notification.objects.filter(notification_type='announcement').count(), 1)

    def test_notification_channels_are_saved_and_enforced_independently(self):
        self.client.force_authenticate(self.owner)
        url = '/api/profile/notification-preferences/'
        response = self.client.patch(url, {'in_app_notifications': False, 'email_notifications': True}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.owner.refresh_from_db()
        mail.outbox = []
        send_notification(self.owner, 'payment_received', 'First', 'Payment recorded.', send_email=True)
        self.assertEqual(Notification.objects.filter(recipient=self.owner, notification_type='payment_received').count(), 0)
        self.assertEqual(len(mail.outbox), 1)
        response = self.client.patch(url, {'in_app_notifications': True, 'email_notifications': False}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.owner.refresh_from_db()
        send_notification(self.owner, 'payment_received', 'Second', 'Payment recorded.', send_email=True)
        self.assertEqual(Notification.objects.filter(recipient=self.owner, notification_type='payment_received').count(), 1)
        self.assertEqual(len(mail.outbox), 1)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(url).data, {'in_app_notifications': True, 'email_notifications': True})
