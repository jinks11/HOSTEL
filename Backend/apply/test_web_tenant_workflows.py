from datetime import date, timedelta
from decimal import Decimal
from io import BytesIO, StringIO
from tempfile import TemporaryDirectory
from urllib.parse import urlencode, urlsplit
from unittest.mock import PropertyMock, patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from PIL import Image
from pypdf import PdfReader
from rest_framework.test import APITestCase

from apply.models import Application, Contract, ContractRenewal, Notification, Payment, STATUS_ACCEPTED, STATUS_CANCELLED, STATUS_PAID
from apply.utils import render_contract_html
from onboard.models import HostelBlock
from reports.models import DamageReport


def image_upload(filename, color='red'):
    image = BytesIO()
    Image.new('RGB', (16, 16), color).save(image, format='PNG')
    return SimpleUploadedFile(filename, image.getvalue(), 'image/png')


@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class WebTenantWorkflowTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        users = get_user_model().objects
        cls.organizer = users.create_user('organizer@example.test', 'TestPass456!', name='Organizer')
        cls.member = users.create_user('member@example.test', name='Member')
        cls.landlord = users.create_superuser('landlord@example.test', name='Landlord')
        cls.block = HostelBlock.objects.create(
            name='Test Hostel', location='Test Location', landlord=cls.landlord,
            total_bedspaces=3, bedspace_price='900.00',
        )

    def create_group(self):
        self.client.force_authenticate(self.organizer)
        response = self.client.post('/apply/group-applications/', {'block': self.block.pk}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        return f"/apply/group-applications/{response.data['id']}/", response.data['id']

    def test_individual_application_targets_the_selected_hostel_and_prevents_duplicates(self):
        other = HostelBlock.objects.create(
            name='Other Hostel', location='Other Area', landlord=self.landlord, total_bedspaces=2,
        )
        self.client.force_authenticate(self.organizer)
        payload = {'block': other.pk}
        submitted = self.client.post('/apply/apply/', payload, format='json')
        self.assertEqual(submitted.status_code, 201, submitted.data)
        self.assertEqual(submitted.data['block'], other.pk)
        self.assertFalse(Application.objects.filter(applicant=self.organizer, block=self.block).exists())
        self.assertEqual(self.client.post('/apply/apply/', payload, format='json').status_code, 400)
        applications = self.client.get('/apply/my-applications/').data
        self.assertEqual([(row['id'], row['block_id']) for row in applications], [(submitted.data['id'], other.pk)])

        self.client.force_authenticate(self.landlord)
        landlord_view = self.client.get('/apply/landlord/applications/', {'block': other.pk})
        self.assertEqual(landlord_view.status_code, 200)
        self.assertEqual([row['id'] for row in landlord_view.data], [submitted.data['id']])

    def test_individual_application_rejects_full_and_ineligible_hostels(self):
        self.client.force_authenticate(self.organizer)
        self.block.gender_policy = 'female'
        self.block.save(update_fields=['gender_policy'])
        result = self.client.post('/apply/apply/', {'block': self.block.pk}, format='json')
        self.assertEqual(result.status_code, 400)
        self.assertIn('block', result.data)

        self.block.gender_policy = 'co'
        self.block.total_bedspaces = 1
        self.block.save(update_fields=['gender_policy', 'total_bedspaces'])
        Application.objects.create(applicant=self.member, block=self.block, status=STATUS_PAID)
        result = self.client.post('/apply/apply/', {'block': self.block.pk}, format='json')
        self.assertEqual(result.status_code, 400)
        self.assertFalse(Application.objects.filter(applicant=self.organizer).exists())

    def test_bedspace_availability_uses_persisted_offers_across_tenant_endpoints(self):
        from onboard.models import Wishlist

        self.block.total_bedspaces = 1
        self.block.save()
        application = Application.objects.create(applicant=self.organizer, block=self.block)
        other = Application.objects.create(applicant=self.member, block=self.block)
        Wishlist.objects.create(user=self.member, block=self.block)
        review = f'/apply/application/{application.pk}/review/'
        offer = {'action': 'offer', 'accept_deadline': (timezone.now().date() + timedelta(days=1)).isoformat()}

        def check_availability(expected):
            self.client.force_authenticate(self.member)
            for path in ('/api/hostel_blocks/', '/api/wishlist/', f'/api/hostel_block/{self.block.pk}/'):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200, response.data)
                row = response.data if isinstance(response.data, dict) else response.data[0]
                self.assertEqual(row['available_bedspaces'], expected, path)
                self.assertEqual(row['has_vacancy'], bool(expected), path)

        check_availability(1)
        self.client.force_authenticate(self.landlord)
        response = self.client.post(review, offer, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        check_availability(0)

        self.client.force_authenticate(self.landlord)
        response = self.client.post(f'/apply/application/{other.pk}/review/', offer, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        response = self.client.get('/api/my_hostel_blocks/')
        self.assertEqual(response.data[0]['available_after_offers'], 0)

        Application.objects.filter(pk=application.pk).update(
            accept_deadline=timezone.now().date() - timedelta(days=1)
        )
        check_availability(1)
        for status, available in ((STATUS_ACCEPTED, 0), ('PAID', 0), (STATUS_CANCELLED, 1)):
            Application.objects.filter(pk=application.pk).update(status=status)
            check_availability(available)

    def test_deadline_worker_expires_bookings_and_reminds_once(self):
        today = timezone.now().date()
        expired = Application.objects.create(
            applicant=self.organizer, block=self.block, status='OFFERED', accept_deadline=today - timedelta(days=1),
        )
        due = Application.objects.create(
            applicant=self.member, block=self.block, status='OFFERED', accept_deadline=today,
        )
        signed = Application.objects.create(applicant=self.organizer, block=self.block, status=STATUS_ACCEPTED)
        contract = Contract.objects.create(
            application=signed, applicant_name=self.organizer.name, immutable=True,
            payment_deadline=timezone.now() - timedelta(seconds=1),
        )
        payment = Payment.objects.create(
            payer=self.organizer, landlord=self.landlord, hostel_block=self.block,
            contract=contract, amount=self.block.bedspace_price, payment_method='bank_transfer', status='processing',
        )
        legacy = Application.objects.create(applicant=self.member, block=self.block, status=STATUS_ACCEPTED)
        legacy_contract = Contract.objects.create(application=legacy, applicant_name=self.member.name, immutable=True)
        paid = Application.objects.create(applicant=self.member, block=self.block, status='PAID')
        Contract.objects.create(
            application=paid, applicant_name=self.member.name, immutable=True, payment_made=True,
            payment_deadline=timezone.now() - timedelta(days=1),
        )
        self.assertEqual(self.block.open_bedspaces, 0)

        for _ in range(2):
            call_command('process_deadlines', stdout=StringIO())

        for booking, expected in ((expired, 'EXPIRED'), (signed, 'EXPIRED'), (due, 'OFFERED'), (paid, 'PAID')):
            booking.refresh_from_db()
            self.assertEqual(booking.status, expected)
        legacy_contract.refresh_from_db()
        self.assertGreater(legacy_contract.payment_deadline, timezone.now())
        payment.refresh_from_db()
        self.assertEqual(payment.status, 'cancelled')
        with self.assertRaises(ValidationError):
            payment.mark_success()
        payment.refresh_from_db()
        self.assertEqual(payment.status, 'cancelled')
        self.assertEqual(
            Notification.objects.filter(related_application__in=[expired, signed], notification_type='application_expired').count(),
            2,
        )
        self.assertEqual(Notification.objects.filter(related_application=due, title='Offer deadline approaching').count(), 1)

        due.withdraw()
        self.assertEqual(self.block.open_bedspaces, 1)

    def test_contract_signing_embeds_signatures_and_calculates_rent_from_dates(self):
        application = Application.objects.create(
            applicant=self.organizer, block=self.block, status='OFFERED',
            accept_deadline=timezone.now().date() + timedelta(days=1),
        )
        start = date(timezone.localdate().year + 1, 2, 1)
        end = start.replace(month=5)
        contract = Contract.objects.create(application=application, applicant_name=self.organizer.name)
        self.client.force_authenticate(self.organizer)
        started = timezone.now()
        with TemporaryDirectory() as media_root, override_settings(MEDIA_ROOT=media_root):
            self.landlord.landlord_signature.save('landlord.png', image_upload('landlord.png', 'blue'))
            path = f'/apply/contracts/{contract.pk}/finalize/'
            missing_dates = self.client.post(path, {'signature_image': image_upload('signature.png')}, format='multipart')
            self.assertEqual(missing_dates.status_code, 400, missing_dates.data)

            filled = self.client.patch(f'/apply/contracts/{contract.pk}/fill/', {
                'start_date': start.isoformat(),
                'end_date': end.isoformat(),
                'stay_duration_months': 1,
            }, format='json')
            self.assertEqual(filled.status_code, 200, filled.data)
            self.assertEqual(filled.data['contract']['stay_duration_months'], 3)
            Contract.objects.filter(pk=contract.pk).update(stay_duration_months=1)
            response = self.client.post(path, {'signature_image': image_upload('signature.png')}, format='multipart')
            self.assertEqual(response.status_code, 200, response.data)
            contract.refresh_from_db()
            with contract.signed_document.open('rb') as document:
                pages = PdfReader(document).pages
                self.assertEqual(sum(len(page.images) for page in pages), 2)

            self.landlord.studentid.save('student.png', image_upload('student.png'))
            self.assertEqual(self.client.get(self.landlord.studentid.url).status_code, 404)
            for url in (contract.signed_document.url, self.landlord.landlord_signature.url):
                download = self.client.get(url)
                try:
                    self.assertEqual(download.status_code, 200)
                finally:
                    download.close()
            self.client.force_authenticate(user=None)
            self.assertEqual(self.client.get(contract.signed_document.url).status_code, 401)
            self.assertEqual(self.client.get(self.landlord.studentid.url).status_code, 401)
            self.client.force_authenticate(self.member)
            self.assertEqual(self.client.get(contract.signed_document.url).status_code, 404)
            self.assertEqual(self.client.get(self.landlord.landlord_signature.url).status_code, 404)
            self.client.force_authenticate(self.landlord)
            download = self.client.get(self.landlord.studentid.url)
            try:
                self.assertEqual(download.status_code, 200)
            finally:
                download.close()

        self.assertEqual(contract.stay_duration_months, 3)
        self.assertEqual(contract.rent_total, Decimal('2700.00'))
        self.assertGreaterEqual(contract.payment_deadline, started + timedelta(days=1))
        application.refresh_from_db()
        self.assertEqual(application.status, STATUS_ACCEPTED)

    def test_template_edits_apply_to_new_contracts_and_signed_pdf_stays_available(self):
        actual_owner = get_user_model().objects.create_user('template-owner@example.test', name='Owner', role='SuperAdmin')
        unrelated = get_user_model().objects.create_user('unrelated@example.test', name='Other owner', role='SuperAdmin')
        self.block.landlord = actual_owner
        self.block.save(update_fields=['landlord'])
        path = f'/apply/contract-templates/hostels/{self.block.pk}/'
        application = Application.objects.create(applicant=self.organizer, block=self.block, status=STATUS_ACCEPTED)
        contract = Contract.objects.create(application=application, applicant_name=self.organizer.name, immutable=True)
        pdf = b'%PDF-1.4 original signed contract'

        with TemporaryDirectory() as media_root, override_settings(MEDIA_ROOT=media_root):
            contract.signed_document.save('signed.pdf', ContentFile(pdf))
            self.client.force_authenticate(unrelated)
            payload = {'title': 'New lease', 'hostel_terms': 'Deposit < rent', 'rules': 'Quiet hours\nNo smoking'}
            self.assertEqual(self.client.patch(path, payload, format='json').status_code, 404)

            self.client.force_authenticate(actual_owner)
            self.assertEqual(self.client.get(path).data['title'], 'Standard Contract - Test Hostel')
            self.assertEqual(self.client.patch(path, payload, format='json').data, payload)
            self.assertEqual(self.client.get(path).data, payload)
            self.assertEqual(self.block.contract_templates.count(), 1)

            self.block.refresh_from_db()
            next_application = Application.objects.create(applicant=self.member, block=self.block)
            next_application.status = 'OFFERED'
            next_application.save(update_fields=['status'])
            html = render_contract_html(next_application.contract)
            self.assertIn('<h1>New lease</h1>', html)
            self.assertIn('Deposit &lt; rent', html)
            self.assertIn('Quiet hours<br>No smoking', html)

            revision = next_application.contract.template_revision
            self.assertEqual(self.client.patch(path, {**payload, 'rules': 'New rules'}, format='json').status_code, 200)
            self.client.force_authenticate(self.member)
            stale = self.client.post(f'/apply/contracts/{next_application.contract.pk}/finalize/', {
                'template_revision': revision,
            }, format='multipart')
            self.assertEqual(stale.status_code, 409, stale.data)

            pdf_path = f'/apply/contracts/{contract.pk}/download/'
            self.client.force_authenticate(self.member)
            self.assertEqual(self.client.get(pdf_path).status_code, 403)
            self.client.force_authenticate(self.organizer)
            self.assertTrue(self.client.get('/apply/my-applications/').data[0]['has_signed_contract'])
            response = self.client.get(pdf_path)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(b''.join(response.streaming_content), pdf)

    def test_group_members_confirm_before_the_organizer_can_submit(self):
        path, group_id = self.create_group()
        response = self.client.post(path, {'action': 'submit'}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertFalse(Application.objects.exists())

        self.client.force_authenticate(self.member)
        response = self.client.get(path)
        self.assertFalse(response.data['has_joined'])
        response = self.client.post(path, {'action': 'submit'}, format='json')
        self.assertEqual(response.status_code, 403, response.data)
        response = self.client.post(path, {'action': 'join'}, format='json')
        self.assertTrue(response.data['has_joined'])
        self.assertEqual(response.data['member_count'], 2)
        self.assertFalse(Application.objects.exists())

        self.client.force_authenticate(self.organizer)
        for _ in range(2):
            response = self.client.post(path, {'action': 'submit'}, format='json')
            self.assertEqual(response.status_code, 200, response.data)
            self.assertIsNotNone(response.data['submitted_at'])
        self.assertCountEqual(
            Application.objects.filter(group_id=group_id).values_list('applicant_id', flat=True),
            [self.organizer.pk, self.member.pk],
        )
        self.assertEqual(Notification.objects.filter(recipient=self.landlord, related_application__group_id=group_id).count(), 2)

    def test_group_submission_rolls_back_if_a_member_already_applied(self):
        path, group_id = self.create_group()
        self.client.force_authenticate(self.member)
        response = self.client.post(path, {'action': 'join'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        response = self.client.post('/apply/apply/', {'block': self.block.pk}, format='json')
        self.assertEqual(response.status_code, 201, response.data)

        self.client.force_authenticate(self.organizer)
        response = self.client.post(path, {'action': 'submit'}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertFalse(Application.objects.filter(group_id=group_id).exists())
        self.assertEqual(Application.objects.count(), 1)

    def test_only_applicant_can_decline_offer_and_landlord_is_notified_once(self):
        application = Application.objects.create(applicant=self.organizer, block=self.block)
        application.offer(self.landlord, timezone.localdate() + timedelta(days=1))
        self.assertTrue(Contract.objects.filter(application=application).exists())
        path = f'/apply/application/{application.pk}/decline/'
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.post(path).status_code, 404)

        self.client.force_authenticate(self.organizer)
        for _ in range(2):
            response = self.client.post(path, {'reason': 'I found other accommodation.'}, format='json')
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(response.data['status'], STATUS_CANCELLED)
        self.assertFalse(Contract.objects.filter(application=application).exists())
        notice = Notification.objects.get(recipient=self.landlord, related_application=application, title='Offer Declined')
        self.assertIn('I found other accommodation.', notice.message)

    def test_password_reset_request_verify_and_confirm(self):
        email = self.organizer.email
        response = self.client.post('/api/auth/password-reset/', {'email': email}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(len(mail.outbox), 1)
        code = mail.outbox[-1].body.splitlines()[0].rsplit(' ', 1)[-1]
        response = self.client.post('/api/auth/password-reset/verify/', {'email': email, 'code': code}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        replacement = 'AnUpdatedPassword762!'
        response = self.client.post('/api/auth/password-reset/confirm/', {
            'email': email, 'code': code, 'new_password': replacement, 'confirm_password': replacement,
        }, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.organizer.refresh_from_db()
        self.assertTrue(self.organizer.check_password(replacement))

    def test_password_reset_limits_guesses_across_verify_and_confirm(self):
        email = self.organizer.email
        request_path = '/api/auth/password-reset/'
        self.assertEqual(self.client.post(request_path, {'email': email}).status_code, 200)
        self.assertEqual(self.client.post(request_path, {'email': email}).status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        code = mail.outbox[-1].body.splitlines()[0].rsplit(' ', 1)[-1]
        wrong_code = str((int(code) + 1) % 1000000).zfill(6)
        verify_path = request_path + 'verify/'
        confirm_path = request_path + 'confirm/'
        for _ in range(4):
            self.assertEqual(self.client.post(verify_path, {'email': email, 'code': wrong_code}).status_code, 400)
        password = 'ReplacementPassword762!'
        payload = {'email': email, 'code': wrong_code, 'new_password': password, 'confirm_password': password}
        self.assertEqual(self.client.post(confirm_path, payload).status_code, 400)
        self.assertEqual(self.client.post(verify_path, {'email': email, 'code': code}).status_code, 400)

    def test_password_change_invalidates_access_and_refresh_tokens(self):
        from rest_framework_simplejwt.tokens import RefreshToken

        refresh = RefreshToken.for_user(self.organizer)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {refresh.access_token}')
        self.assertEqual(self.client.get('/api/me/').status_code, 200)
        self.organizer.set_password('NewTestPassword762!')
        self.organizer.save(update_fields=['password'])

        self.assertEqual(self.client.get('/api/me/').status_code, 401)
        self.client.credentials()
        self.assertEqual(self.client.post('/api/token/refresh/', {'refresh': str(refresh)}).status_code, 401)

    def test_legacy_password_setup_route_is_closed(self):
        self.assertEqual(self.client.get(f'/onboard/set_password/{self.organizer.pk}/').status_code, 404)

    def test_landlord_cannot_sign_as_the_applicant(self):
        application = Application.objects.create(applicant=self.organizer, block=self.block, status=STATUS_ACCEPTED)
        contract = Contract.objects.create(application=application, applicant_name=self.organizer.name)
        self.client.force_authenticate(self.landlord)

        response = self.client.post(f'/apply/contracts/{contract.pk}/finalize/', {
            'signature_image': image_upload('signature.png'),
        }, format='multipart')

        self.assertEqual(response.status_code, 403)
        contract.refresh_from_db()
        self.assertFalse(contract.signed_by_applicant)
        self.assertFalse(contract.immutable)

    def test_payment_checkout_is_reused_and_appears_in_tenant_history(self):
        application = Application.objects.create(applicant=self.organizer, block=self.block, status=STATUS_ACCEPTED)
        contract = Contract.objects.create(application=application, applicant_name=self.organizer.name, immutable=True)
        self.client.force_authenticate(self.organizer)
        checkout = 'https://example.test/checkout'
        with patch('apply.views.payment_gateway') as gateway:
            gateway.test_mode = False
            gateway.initiate_payment.return_value = {'success': True, 'payment_url': checkout, 'gateway_reference': 'test-session'}
            payload = {'contract_id': contract.pk, 'payment_method': 'bank_transfer'}
            response = self.client.post('/api/payments/initiate/', payload, format='json')
            self.assertEqual(response.status_code, 201, response.data)
            reference = response.data['payment']['reference']
            response = self.client.post('/api/payments/initiate/', payload, format='json')
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(response.data['payment']['reference'], reference)
            gateway.initiate_payment.assert_called_once()

        self.assertEqual(Payment.objects.filter(contract=contract).count(), 1)
        response = self.client.get('/api/payments/history/')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data[0]['contract'], contract.pk)
        self.assertEqual(response.data[0]['payment_url'], checkout)

    def test_full_stay_checkout_and_rent_report_agree(self):
        application = Application.objects.create(applicant=self.organizer, block=self.block, status=STATUS_ACCEPTED)
        contract = Contract.objects.create(
            application=application, applicant_name=self.organizer.name, immutable=True,
            stay_duration_months=3, payment_deadline=timezone.now() + timedelta(days=1),
        )
        self.client.force_authenticate(self.organizer)
        with patch('apply.services.payment_gateway.PaymentGatewayService.test_mode', new_callable=PropertyMock, return_value=True):
            response = self.client.post('/api/payments/initiate/', {
                'contract_id': contract.pk, 'payment_method': 'bank_transfer',
            }, format='json')
            self.assertEqual(response.status_code, 201, response.data)
            self.assertEqual(Decimal(response.data['payment']['amount']), Decimal('2700.00'))
            reference = response.data['payment']['reference']

            self.client.force_authenticate(self.landlord)
            report = self.client.get('/api/reports/rent-due/')
            self.assertEqual(report.status_code, 200, report.data)
            self.assertEqual(report.data['total_outstanding'], Decimal('2700.00'))

            self.block.bedspace_price = Decimal('1000.00')
            self.block.save(update_fields=['bedspace_price'])
            self.client.force_authenticate(self.organizer)
            response = self.client.post(f'/api/payments/simulate/{reference}/', {'action': 'success'})
            self.assertEqual(response.status_code, 200, response.data)

        self.client.force_authenticate(self.landlord)
        report = self.client.get('/api/reports/rent-due/')
        row = report.data['tenants'][0]
        self.assertEqual(row['rent_status'], 'paid')
        self.assertEqual(row['amount_due'], Decimal('2700.00'))
        self.assertEqual(row['amount_received'], Decimal('2700.00'))
        self.assertEqual(report.data['total_outstanding'], 0)

    def test_browser_checkout_returns_to_website_and_matches_the_landlord_rent_report(self):
        application = Application.objects.create(applicant=self.organizer, block=self.block, status=STATUS_ACCEPTED)
        contract = Contract.objects.create(
            application=application, applicant_name=self.organizer.name, immutable=True,
            payment_deadline=timezone.now() + timedelta(days=1),
        )
        with override_settings(FRONTEND_URL='https://hms.example.test'), patch(
            'apply.services.payment_gateway.PaymentGatewayService.test_mode',
            new_callable=PropertyMock, return_value=True,
        ):
            def pay(renewal_id=None):
                self.client.force_authenticate(self.organizer)
                payload = {'contract_id': contract.pk, 'payment_method': 'mtn_momo', 'phone_number': '+260977111111'}
                if renewal_id:
                    payload['renewal_id'] = renewal_id
                checkout = self.client.post('/api/payments/initiate/', payload, format='json')
                self.assertEqual(checkout.status_code, 201, checkout.data)
                ref = checkout.data['payment']['reference']
                url = urlsplit(checkout.data['payment_url'])
                self.client.force_authenticate(None)
                result = self.client.post(
                    f'{url.path}?{url.query}', urlencode({'action': 'success'}),
                    content_type='application/x-www-form-urlencoded',
                )
                self.assertEqual(result.status_code, 303)
                self.assertEqual(result['Location'], f'https://hms.example.test/payment/complete/{ref}/')
                self.client.force_authenticate(self.organizer)
                history = self.client.get('/api/payments/history/').data
                payment = next(item for item in history if item['reference'] == ref)
                self.assertEqual((payment['status'], payment['renewal'], payment['payment_method']), ('success', renewal_id, 'mtn_momo'))
                self.assertIsNotNone(payment['paid_at'])
                return ref

            initial = pay()
            renewal = ContractRenewal.objects.create(
                contract=contract, start_date=timezone.localdate() + timedelta(days=30),
                end_date=timezone.localdate() + timedelta(days=60), terms='Renewal',
                status='signed', amount=Decimal('900.00'),
            )
            extended = pay(renewal.pk)

        self.client.force_authenticate(self.landlord)
        report = self.client.get('/api/reports/rent-due/')
        self.assertEqual(report.status_code, 200, report.data)
        self.assertEqual(report.data['total_outstanding'], 0)
        charges = {row.get('renewal_id'): row for row in report.data['tenants']}
        self.assertEqual(charges[None]['payment_references'], [initial])
        self.assertEqual(charges[renewal.pk]['payment_references'], [extended])
        self.assertTrue(all(row['rent_status'] == 'paid' for row in charges.values()))

    def test_paying_one_booking_cancels_the_other_checkout_session(self):
        another_block = HostelBlock.objects.create(
            name='Alternate hostel', landlord=self.landlord, total_bedspaces=3, bedspace_price='800.00',
        )
        other_application = Application.objects.create(applicant=self.organizer, block=another_block, status=STATUS_ACCEPTED)
        other_contract = Contract.objects.create(
            application=other_application, applicant_name=self.organizer.name, immutable=True,
        )
        application = Application.objects.create(applicant=self.organizer, block=self.block, status=STATUS_ACCEPTED)
        contract = Contract.objects.create(application=application, applicant_name=self.organizer.name, immutable=True)

        self.client.force_authenticate(self.organizer)
        with patch('apply.services.payment_gateway.PaymentGatewayService.test_mode', new_callable=PropertyMock, return_value=True):
            references = []
            for booking in (other_contract, contract):
                response = self.client.post('/api/payments/initiate/', {
                    'contract_id': booking.pk, 'payment_method': 'bank_transfer',
                }, format='json')
                self.assertEqual(response.status_code, 201, response.data)
                references.append(response.data['payment']['reference'])
            cancelled, settled = references
            response = self.client.post(f'/api/payments/simulate/{settled}/', {'action': 'success'})
            self.assertEqual(response.status_code, 200, response.data)
            self.client.post(f'/api/payments/simulate/{cancelled}/', {'action': 'success'})

        other_application.refresh_from_db()
        payment = Payment.objects.get(reference=cancelled)
        self.assertEqual(other_application.status, STATUS_CANCELLED)
        self.assertEqual(payment.status, 'cancelled')
        self.assertEqual(Payment.objects.get(reference=settled).status, 'success')
        history = self.client.get('/api/payments/history/').data
        self.assertIsNone(next(record for record in history if record['reference'] == cancelled)['payment_url'])

    def test_rent_report_distinguishes_overdue_from_expired_reservations(self):
        application = Application.objects.create(applicant=self.member, block=self.block, status=STATUS_ACCEPTED)
        Contract.objects.create(
            application=application, applicant_name=self.member.name, immutable=True,
            stay_duration_months=2, payment_deadline=timezone.now() - timedelta(minutes=1),
        )
        self.client.force_authenticate(self.landlord)
        report = self.client.get('/api/reports/rent-due/')
        self.assertEqual(report.data['tenants'][0]['rent_status'], 'overdue')
        self.assertEqual(report.data['overdue_count'], 1)
        self.assertEqual(report.data['total_outstanding'], Decimal('1800.00'))

        call_command('process_deadlines', stdout=StringIO())
        report = self.client.get('/api/reports/rent-due/')
        self.assertEqual(report.data['tenants'][0]['rent_status'], 'expired')
        self.assertEqual(report.data['overdue_count'], 0)
        self.assertEqual(report.data['total_outstanding'], 0)

    def test_tenant_cannot_report_damage_to_an_unrelated_landlord(self):
        self.client.force_authenticate(self.organizer)
        response = self.client.post('/reports/api/damage-reports/create/', {
            'landlord_id': self.landlord.pk,
            'description': 'The pipe is leaking.',
            'location': 'Bathroom',
            'priority': 'high',
        }, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertFalse(DamageReport.objects.exists())

    def test_tenant_can_upload_multiple_damage_report_images_and_see_status(self):
        Application.objects.create(applicant=self.organizer, block=self.block, status=STATUS_PAID)
        image = BytesIO()
        Image.new('RGB', (16, 16)).save(image, format='PNG')
        uploads = [SimpleUploadedFile(f'photo-{index}.png', image.getvalue(), 'image/png') for index in range(2)]
        self.client.force_authenticate(self.organizer)
        with TemporaryDirectory() as media_root, override_settings(MEDIA_ROOT=media_root):
            response = self.client.post('/reports/api/damage-reports/create/', {
                'landlord_id': self.landlord.pk,
                'description': 'The pipe is leaking.',
                'location': 'Bathroom',
                'priority': 'high',
                'uploaded_images': uploads,
            }, format='multipart')
            self.assertEqual(response.status_code, 201, response.data)
            self.assertEqual(len(DamageReport.objects.get(pk=response.data['id']).images), 2)

        response = self.client.get('/reports/api/damage-reports/my/')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data[0]['status'], 'pending')
