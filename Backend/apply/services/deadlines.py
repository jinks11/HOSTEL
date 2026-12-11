from datetime import timedelta

from django.db import transaction
from django.db.models import Q

from apply.models import Application, Contract, Notification, STATUS_ACCEPTED, STATUS_EXPIRED, STATUS_OFFERED
from apply.services.notification import send_notification


def notify_deadline(application, notification_type, title, message):
    send_notification(
        recipient=application.applicant,
        notification_type=notification_type,
        title=title,
        message=message,
        related_application=application,
        related_hostel=application.block,
    )


def remind_once(application, notification_type, title, message):
    if not application.applicant.in_app_notifications:
        return
    previous = Notification.objects.filter(
        related_application=application,
        recipient_id=application.applicant_id,
        notification_type=notification_type,
        title=title,
    )
    if application.processed_at:
        previous = previous.filter(created_at__gte=application.processed_at)
    if not previous.exists():
        notify_deadline(application, notification_type, title, message)
        return 'reminder'


def expire(application, now, title, message):
    application.status = STATUS_EXPIRED
    application.processed_at = now
    application.save(update_fields=['status', 'processed_at'])
    notify_deadline(application, 'application_expired', title, message)
    return 'expired'


@transaction.atomic
def process_offer_deadline(application_id, now):
    application = Application.objects.select_for_update().filter(
        pk=application_id, status=STATUS_OFFERED, accept_deadline__isnull=False,
    ).first()
    if not application:
        return
    days_remaining = (application.accept_deadline - now.date()).days
    hostel = application.block.name
    if days_remaining < 0:
        return expire(application, now, 'Offer expired', f'Your offer for {hostel} has expired.')
    if days_remaining <= 1:
        return remind_once(
            application, 'application_offered', 'Offer deadline approaching',
            f'Your offer for {hostel} is open through {application.accept_deadline:%d %b %Y}.',
        )


@transaction.atomic
def process_payment_deadline(contract_id, now):
    contract = Contract.objects.select_for_update().filter(
        pk=contract_id, immutable=True, payment_made=False,
    ).first()
    if not contract:
        return
    application = Application.objects.select_for_update().filter(
        pk=contract.application_id, status=STATUS_ACCEPTED,
    ).first()
    if not application:
        return
    if contract.payment_deadline is None:
        contract.payment_deadline = contract.get_payment_deadline(now)
        contract.save(update_fields=['payment_deadline'])

    remaining = contract.payment_deadline - now
    hostel = application.block.name
    if remaining <= timedelta(0):
        contract.payments.filter(status__in=['pending', 'processing']).update(
            status='cancelled', status_message='Payment deadline passed.', updated_at=now,
        )
        return expire(
            application, now, 'Payment deadline passed',
            f'Your payment deadline for {hostel} passed and the bedspace was released.',
        )
    if remaining <= timedelta(days=1):
        return remind_once(
            application, 'payment_overdue', 'Payment deadline approaching',
            f'Pay for your bedspace at {hostel} by {contract.payment_deadline:%d %b %Y %H:%M %Z}.',
        )


def process_deadlines(now):
    offers = Application.objects.filter(
        status=STATUS_OFFERED, accept_deadline__lte=now.date() + timedelta(days=1),
    ).order_by('pk').values_list('pk', flat=True)
    payments = Contract.objects.filter(
        application__status=STATUS_ACCEPTED, immutable=True, payment_made=False,
    ).filter(
        Q(payment_deadline__isnull=True) | Q(payment_deadline__lte=now + timedelta(days=1)),
    ).order_by('pk').values_list('pk', flat=True)
    results = {'offers_expired': 0, 'contracts_expired': 0, 'reminders': 0}
    for records, process, count_key in (
        (offers, process_offer_deadline, 'offers_expired'),
        (payments, process_payment_deadline, 'contracts_expired'),
    ):
        for pk in records.iterator(chunk_size=250):
            result = process(pk, now)
            if result == 'expired':
                results[count_key] += 1
            elif result == 'reminder':
                results['reminders'] += 1
    return results
