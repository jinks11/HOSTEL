from django.db import IntegrityError, transaction
from django.test import TestCase

from apply.models import Application, STATUS_PAID
from onboard.models import Bedspace, HostelBlock, Room, User


class BedspaceModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.landlord = User.objects.create_user('manager@example.test', role='SuperAdmin')
        cls.block = HostelBlock.objects.create(name='Hostel', landlord=cls.landlord, total_bedspaces=2)
        cls.room = Room.objects.create(block=cls.block, label='101')
        cls.bed = Bedspace.objects.create(room=cls.room, label='1')

    def test_room_labels_are_unique_per_hostel(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Room.objects.create(block=self.block, label='101')
        other = HostelBlock.objects.create(name='Other hostel', landlord=self.landlord, total_bedspaces=1)
        self.assertEqual(Room.objects.create(block=other, label='101').label, '101')

    def test_bed_labels_are_unique_per_room(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Bedspace.objects.create(room=self.room, label='1')
        other_room = Room.objects.create(block=self.block, label='102')
        self.assertEqual(Bedspace.objects.create(room=other_room, label='1').label, '1')

    def test_bed_accepts_a_new_assignment_after_the_previous_tenant_leaves(self):
        tenant = User.objects.create_user('tenant@example.test')
        other = User.objects.create_user('other@example.test')
        application = Application.objects.create(
            block=self.block, applicant=tenant, status=STATUS_PAID, bedspace=self.bed,
        )
        with self.assertRaises(IntegrityError), transaction.atomic():
            Application.objects.create(block=self.block, applicant=other, status=STATUS_PAID, bedspace=self.bed)
        application.leave_hostel()
        new_assignment = Application.objects.create(
            block=self.block, applicant=other, status=STATUS_PAID, bedspace=self.bed,
        )
        self.assertEqual(self.bed.assignment, new_assignment)
