from django.conf import settings
from django.core.mail import send_mail
import logging

logger = logging.getLogger(__name__)


def send_notification(
        recipient, 
        notification_type, 
        title,
        message,
        related_application=None, 
        related_hostel=None, 
        send_email=False
    ):
    """
    Create an in-app notification and optionally send an email notification.

    Args:
        recipient: User object to notify
        notification_type: Onr of Notification.NOTIFICATION_TYPES
        related_application: Optional Application object related to the notification
        related_hostel: Optional Hostel object related to the notification
        send_email: Whether to also send email notification

    Returns:
        Notification object created
    """
    from apply.models import Notification

    notification = None
    if recipient.in_app_notifications:
        notification = Notification.objects.create(
            recipient=recipient,
            notification_type=notification_type,
            title=title,
            message=message,
            related_application=related_application,
            related_hostel=related_hostel,
        )

        logger.info(f"Notification created: {notification_type} for user {recipient.email}")

    # Optionally send email notification
    if send_email and recipient.email_notifications and recipient.email:
        try:
            send_mail(
                subject=title,
                message=message,
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[recipient.email],
                fail_silently=False,
            )
            logger.info(f"Email notification sent to {recipient.email}")
        except Exception as e:
            logger.error(f"Failed to send email to {recipient.email}: {e}")
    return notification

def notify_landlord_new_application(application):
    """
    Notify landlord when a new application is received.
    """
    landlord = application.block.landlord
    if not landlord:
        logger.warning(f"No landlord found for block {application.block.id}")
        return None
    
    return send_notification(
        recipient=landlord,
        notification_type='application_received',
        title = f"New Application: {application.block.name}",
        message=f"{application.applicant.name or application.applicant.email} has applied for accomodation at {application.block.name}.",
        related_application=application,
        related_hostel=application.block,
        send_email=False
    )

def notify_applicant_offered(application):
    """
    Notify applicant when their application is offered.
    """
    applicant=application.applicant
    return send_notification(
        recipient=applicant,
        notification_type='application_offered',
        title=f"Offer Received: {application.block.name}",
        message=f"Congratulations! You have been offered accommodation at {application.block.name}. Please accept before {application.accept_deadline}.",
        related_application=application,
        related_hostel=application.block,
        send_email=False
    )

def notify_landlord_accepted(application):
    """
    Notify landlord when an applicant accepts an offer.
    """
    landlord = application.block.landlord
    if not landlord:
        return None
    
    return send_notification(
        recipient=landlord,
        notification_type='application_accepted',
        title=f"Offer Accepted: {application.block.name}",
        message=f"{application.applicant.name or application.applicant.email} has accepted the offer for accommodation at {application.block.name}.",
        related_application=application,
        related_hostel=application.block,
        send_email=False,
    )

def notify_applicant_rejected(application, reason=None):
    """
    Notify applicant when their application is rejected.
    """
    applicant = application.applicant
    rejection_message = f"Unfortunately, your application for accommodation at {application.block.name} has been rejected."
    if reason:
        rejection_message += f" Reason: {reason}"
    
    return send_notification(
        recipient=applicant,
        notification_type='application_rejected',
        title=f"Application Rejected: {application.block.name}",
        message=rejection_message,
        related_application=application,
        related_hostel=application.block,
        send_email=False,
    )

def notify_applicant_expired(application):
    """
    Notify applicant when their application offer has expired.
    """
    applicant = application.applicant
    return send_notification(
        recipient=applicant,
        notification_type='application_expired',
        title=f"Application Expired: {application.block.name}",
        message=f"Your offer for accommodation at {application.block.name} has expired as of {application.accept_deadline}.",
        related_application=application,
        related_hostel=application.block,
        send_email=True,
    )

def notify_contract_signed(contract):
    """
    Notify landlord when contract is signed.
    """
    landlord = contract.application.block.landlord
    if not landlord:
        return None
    
    return send_notification(
        recipient=landlord,
        notification_type='contract_signed',
        title=f"Contract Signed: {contract.application.block.name}",
        message=f"{contract.applicant_name} has signed the contract for {contract.application.block.name}.",
        related_application=contract.application,
        related_hostel=contract.application.block,
        send_email=False,
    )

def notify_payment_received(contract):
    """
    Notify both parties when payment is received.
    """
    # Notify landlord
    landlord = contract.application.block.landlord
    if landlord:
        send_notification(
            recipient=landlord,
            notification_type='payment_received',
            title=f"Payment Received: {contract.application.block.name}",
            message=f"Payment has been received from {contract.applicant_name} for accommodation at {contract.application.block.name}.",
            related_application=contract.application,
            related_hostel=contract.application.block,
            send_email=True,
        )

    # Notify applicant
    return send_notification(
        recipient=contract.application.applicant,
        notification_type='payment_received',
        title=f"Payment Confirmed: {contract.application.block.name}",
        message=f"Your payment for accommodation at {contract.application.block.name} has been received and confirmed. Contact the caretaker for room assignment.",
        related_application=contract.application,
        related_hostel=contract.application.block,
        send_email=True,
    )

def notify_payment_overdue(contract):
    """
    Remind applicant about upcoming payment deadline.
    """
    return send_notification(
        recipient=contract.application.applicant,
        notification_type='payment_reminder',
        title=f"Payment Reminder: {contract.application.block.name}",
        message=f"Your payment deadline for {contract.application.block.name} is approaching on {contract.payment_deadline.strftime('%B %d, %Y')}.",
        related_application=contract.application,
        related_hostel=contract.application.block,
        send_email=True,
    )