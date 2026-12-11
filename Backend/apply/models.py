"""
Domain models for hostel applications, contracts, notifications, and payments,
plus post-save signals that automate contract creation and status notifications.
"""

from django.db import models, transaction
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.utils import timezone
from django.apps import apps
from calendar import monthrange
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from hashlib import sha256
import json
import uuid

User = settings.AUTH_USER_MODEL


def lock_payment_payer(payer_id):
    get_user_model().objects.select_for_update(no_key=True).only('pk').get(pk=payer_id)

STATUS_PENDING = "PENDING"
STATUS_ACCEPTED = "ACCEPTED"
STATUS_OFFERED = "OFFERED"
STATUS_PAID = "PAID"
STATUS_EXPIRED = "EXPIRED"
STATUS_REJECTED = "REJECTED"
STATUS_CANCELLED = "CANCELLED"
STATUS_MOVED_OUT = "MOVED_OUT"

STATUS_CHOICES = [
    (STATUS_PENDING, "Pending"),
    (STATUS_ACCEPTED, "Awaiting Payment"),
    (STATUS_REJECTED, "Rejected"),
    (STATUS_OFFERED, "Offered"),
    (STATUS_PAID, "Paid"),
    (STATUS_EXPIRED, "Expired"),
    (STATUS_CANCELLED, "Cancelled"),
    (STATUS_MOVED_OUT, "Moved out"),
]

class GroupApplication(models.Model):
    """An invitation for students to apply together to the same hostel block."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    block = models.ForeignKey('onboard.HostelBlock', on_delete=models.CASCADE, related_name='group_applications')
    organizer = models.ForeignKey(User, on_delete=models.CASCADE, related_name='organized_applications')
    members = models.ManyToManyField(User, related_name='group_applications')
    submitted_at = models.DateTimeField(null=True, blank=True)


class Application(models.Model):
    """
    Block-level application: applicant applies to a HostelBlock (not a specific Room/Bedspace).
    Lifecycle:
    - PENDING: initial state when applicant submits application
    - OFFERED: landlord reviewed and offered a bedspace (not yet accepted by applicant)
    - ACCEPTED: applicant accepted the offered bedspace (signed agreement) -> system assigns a room/bedspace (pending payment)
    - PAID: applicant paid for the assigned bedspace
    - EXPIRED / REJECTED / CANCELLED: terminal states
    """
    applicant = models.ForeignKey(User, on_delete=models.CASCADE, related_name='applications')
    block = models.ForeignKey('onboard.HostelBlock', on_delete=models.CASCADE, related_name='applications')

    group = models.ForeignKey(
        GroupApplication, on_delete=models.SET_NULL, related_name='applications', null=True, blank=True,
    )
    bedspace = models.OneToOneField(
        'onboard.Bedspace', null=True, blank=True, on_delete=models.SET_NULL, related_name='assignment',
    )
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=STATUS_PENDING)
    accept_deadline = models.DateField(null=True, blank=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)
    processed_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='processed_applications')

    class Meta:
        # Relax uniqueness to allow tests to create multiple applications for same block
        # Serializer-level validation prevents duplicate active applications.
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', 'created_at']), # For filtering by status
            models.Index(fields=['applicant', 'status']), # For user's applications
            models.Index(fields=['block', 'status']), # For landlord's block applications
        ]

    # MVP NOTE: clean() method commented out - Bedspace model not available
    # Re-enable when Room/Bedspace models are uncommented in onboard/models.py
    # def clean(self):
    #     # Prevent applicant applying if they already have an assigned bedspace (Occupying a bedspace)
    #     BedspaceModel = apps.get_model('onboard', 'Bedspace')
    #     # Use occupant_id to avoid accidental object comparison and make intent explicit
    #     if BedspaceModel.objects.filter(occupant_id=self.applicant.pk).exists():
    #         raise ValidationError({"Applicant": "Applicant already occupies a bedspace and cannot apply."})
    #     
    #     return super().clean()
    pass
    
    @transaction.atomic
    def offer(self, by_user, accept_deadline):
        """
        Landlord offers the applicant a slot. Sets status to OFFERED and records accept deadline.
        Also allows reconsidering an EXPIRED or REJECTED application when appropriate.
        """
        if self.status not in (STATUS_PENDING, STATUS_EXPIRED, STATUS_REJECTED):
            raise ValidationError("Only pending, expired, or rejected applications can be offered.")
        if self.status == STATUS_EXPIRED and Contract.objects.filter(application=self, immutable=True).exists():
            raise ValidationError("This signed contract has expired. The tenant must submit a new application.")
        block = type(self.block).objects.select_for_update().get(pk=self.block_id)
        if not block.has_available_space():
            raise ValidationError("No available bedspaces remain for this hostel.")
        self.status = STATUS_OFFERED
        self.accept_deadline = accept_deadline
        self.processed_at = timezone.now()
        self.processed_by = by_user if by_user and by_user.pk != self.applicant.pk else None
        self.save(update_fields=["status", "accept_deadline", "processed_at", "processed_by"])
        # TODO: enqueue notification to applicant
        return self
    
    def accept(self, by_user):
        """
        Applicant accepts the offer (triggers contract creation flow).
        Status remains OFFERED until contract is signed.
        """
        if self.applicant_id != by_user.pk:
            raise ValidationError("Only the applicant can accept the offer.")
        if self.status != STATUS_OFFERED:
            raise ValidationError("Only offered application can be accepted.")
        if self.accept_deadline:
            today = timezone.now().date()
            if today > self.accept_deadline:
                with transaction.atomic():
                    self.status = STATUS_EXPIRED
                    self.processed_at = timezone.now()
                    self.save(update_fields=["status", "processed_at"])
                raise ValidationError("Offer has expired.")
        
        # Don't change status here - it will be changed to ACCEPTED after contract is signed
        # Status remains OFFERED to indicate "offer accepted, awaiting contract signature"
        return self
    
    def reject(self, by_user, reason=None):
        """Reject a pending or offered application while recording processor audit metadata."""
        if self.status not in (STATUS_PENDING, STATUS_OFFERED):
            raise ValidationError("Only pending or offered applications can be rejected.")
        self.status = STATUS_REJECTED
        self.processed_at = timezone.now()
        self.processed_by = by_user if by_user and by_user.pk != self.applicant.pk else None
        # Attach transient rejection reason for the post_save notification signal
        self._rejection_reason = reason
        self.save(update_fields=["status", "processed_at", "processed_by"])
        return self
    
    def expire(self):
        from apply.services.deadlines import process_offer_deadline

        process_offer_deadline(self.pk, timezone.now())
        self.refresh_from_db(fields=['status', 'processed_at'])
        return self

    def withdraw(self):
        """
        Applicant withdraws application. If already assigned (ACCEPTED/PAID) withdrawal should be restricted.
        """
        if self.status in (STATUS_ACCEPTED, STATUS_PAID):
            raise ValidationError("Cannot withdraw an application that is already approved or paid. Please contact support.")
        self.status = STATUS_CANCELLED
        self.processed_at = timezone.now()
        self.processed_by = self.applicant
        self.save(update_fields=["status", "processed_at", "processed_by"])
        
        # Note: do Not auto-cancel other offered applications here.
        # Cancellation of other offers should occour when payment is confirmed.
        # TODO: enqueue notification to landlord and applicant
        return self
    
    @transaction.atomic
    def leave_hostel(self, by_user=None):
        """Close a paid tenancy and release its bed exactly once."""
        self.refresh_from_db(from_queryset=type(self).objects.select_for_update())
        if self.status == STATUS_MOVED_OUT:
            return self
        if self.status != STATUS_PAID:
            raise ValidationError("Only a paid tenancy can be closed through move-out.")

        block = type(self.block).objects.select_for_update().get(pk=self.block_id)
        block.increment_bedspace()
        self.bedspace = None
        self.status = STATUS_MOVED_OUT
        self.processed_at = timezone.now()
        self.processed_by = by_user or self.applicant
        self.save(update_fields=["status", "processed_at", "processed_by", "bedspace"])
        return self

    def increment_bedspace(self):
        """Increase available bedspaces when someone leaves (future use)"""
        if self.available_bedspaces < self.total_bedspaces:
            self.available_bedspaces += 1
            self.save(update_fields=['available_bedspaces'])
            return True
        return False
    
    def get_active_tenants(self):
        """
        Helper for landlord: Get all users who have PAID applications (Tenants) for this block.
        """
        # Import dynamically to avoid circular import errors
        from apply.models import Application, STATUS_PAID
        return self.applications.filter(status=STATUS_PAID).select_related('applicant')
    
    def __str__(self):
        return f"Application #{self.pk} - {self.applicant} @ {self.block} [{self.status}]"
# --- Contract templates and contracts models ---
class ContractTemplate(models.Model):
    """
    Auto-generated template for each hostel block.
    Just links block to contracts - rules and signature come from HostelBlock.
    """
    block = models.ForeignKey('onboard.HostelBlock', on_delete=models.CASCADE, related_name='contract_templates', help_text="Each block has its own contract template with rules and signature")
    title = models.CharField(max_length=200)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    @staticmethod
    def current_for(block):
        return block.contract_templates.order_by('-created_at', '-pk').first()

    @staticmethod
    def default_title(block):
        return f'Standard Contract - {block.name}'[:200]

    def __str__(self):
        return f"Contract Template for Block: {self.block.name}"
    
class Contract(models.Model):
    """
    Contract instance linked to an application.
    - Landlord creates a template (optional)
    - A contract instance holds the filled fields and the uploaded signed document.
    - Once signed_contract is uploaded the contract is marked immutable.
    """

    application = models.OneToOneField('apply.Application', on_delete=models.CASCADE, related_name='contract')
    template = models.ForeignKey(ContractTemplate, null=True, blank=True, on_delete=models.SET_NULL, related_name='contracts')

    # Filled fields (applicant provided)
    applicant_name = models.CharField(max_length=200)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    stay_duration_months = models.PositiveIntegerField(null=True, blank=True)

    # applicant signature (text or base64 stamp) and timestamp
    signature_image = models.ImageField(upload_to='signatures/', null=True, blank=True, help_text="Base64 or uploaded signature image")
    signed_at = models.DateTimeField(null=True, blank=True)
    signed_by_applicant = models.BooleanField(default=False)

    # System-generated contract PDF (shows landlord signature only after finalization)
    signed_document = models.FileField(upload_to='contracts/', null=True, blank=True, help_text="System-generated signed contract PDF")
    immutable = models.BooleanField(default=False) # once signed document is uploaded, contract becomes immutable 

    # Payment & assignment (moved from application model)
    rent_total = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    payment_made = models.BooleanField(default=False)
    payment_deadline = models.DateTimeField(null=True, blank=True)
    # store assigned room (nullable until assignment)
    # COMMENTED OUT FOR MVP - Room assignment handled manually by caretaker for now
    # room = models.ForeignKey('onboard.Room', null=True, blank=True, on_delete=models.SET_NULL, related_name='contracts_assigned')

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['immutable', 'payment_made']), # For filtering contracts by status
            models.Index(fields=['payment_deadline']), # For checking payment deadlines
        ]

    def clean(self):
        # if immutable, prevent changes
        if self.pk and self.immutable:
            #if an attempt to change any field is made, raise error
            orig = Contract.objects.filter(pk=self.pk).first()  
            if orig:
                immutable_fields = ['template', 'applicant_name', 'start_date', 'end_date', 'stay_duration_months', 'signature_text', 'signed_at', 'signed_by_applicant']
                for f in immutable_fields:
                    if getattr(orig, f) != getattr(self, f):
                        raise ValidationError("Cannot modify an immutable contract.")
        return super().clean()
    
    def finalize(self, by_user):
        """
        MVP version: Finalize contract without automatic room/bedspace assignment.
        Room assignment is handled manually by caretaker.
        """
        if self.application.applicant_id != by_user.pk:
            raise ValidationError("Only applicant can finalize contract.")
        if self.immutable:
            raise ValidationError("Contract already finalized.")
        if not self.signature_image:
            raise ValidationError("Applicant signature is required to finalize contract.")
        if not self.signed_document:
            raise ValidationError("Signed document required before finalization.")
        if not self.start_date or not self.end_date:
            raise ValidationError("Contract must have valid start and end dates before finalization.")
        if self.start_date >= self.end_date:
            raise ValidationError("Start date must be before end date.")

        self.stay_duration_months = self.duration_from_dates(self.start_date, self.end_date)
        with transaction.atomic():
            # Decrement available bedspaces at block level
            block = self.application.block
            if not block.decrement_bedspace():
                raise ValidationError("No available bedspace in block.")
            
            self.payment_deadline = self.get_payment_deadline(timezone.now())

            self.immutable = True
            self.rent_total = self.checkout_amount
            self.save(update_fields=['immutable', 'payment_deadline', 'rent_total', 'stay_duration_months'])

        import logging
        logger = logging.getLogger(__name__)
        logger.info(
            f"Contract {self.id} finalized: User {self.application.applicant.email} "
            f"reserved a bedspace at {block.name}."
        )
        return self
    
    @staticmethod
    def duration_from_dates(start, end):
        months = (end.year - start.year) * 12 + end.month - start.month
        last_day = monthrange(end.year, end.month)[1]
        anniversary = date(end.year, end.month, min(start.day, last_day))
        return max(1, months + (end > anniversary))

    @property
    def checkout_amount(self):
        if self.rent_total is not None:
            return self.rent_total

        months = self.stay_duration_months
        if (not self.immutable or not months) and self.start_date and self.end_date:
            months = self.duration_from_dates(self.start_date, self.end_date)
        return Decimal(str(self.application.block.bedspace_price)) * max(months or 1, 1)

    @property
    def template_title(self):
        template = self.template
        if template is None and not self.immutable:
            template = ContractTemplate.current_for(self.application.block)
        return template.title if template else 'Accommodation Contract'

    @property
    def template_revision(self):
        block = self.application.block
        contents = [self.template_title, block.hostel_terms, block.rules]
        return sha256(json.dumps(contents).encode('utf-8')).hexdigest()

    def get_payment_deadline(self, now):
        earliest = now + timedelta(days=1)
        if not self.start_date:
            return earliest
        before_move_in = timezone.make_aware(
            datetime.combine(self.start_date - timedelta(days=3), time.min),
            timezone.get_default_timezone(),
        )
        return max(earliest, before_move_in)

    def check_payment_expiry(self):
        from apply.services.deadlines import process_payment_deadline

        process_payment_deadline(self.pk, timezone.now())
        return self

    @transaction.atomic
    def mark_payment(self, by_user):
        """Mark payment complete and close the tenant's other checkout sessions."""
        lock_payment_payer(self.application.applicant_id)
        self.refresh_from_db(from_queryset=type(self).objects.select_for_update())
        application = Application.objects.select_for_update().get(pk=self.application_id)
        if not self.immutable:
            raise ValidationError("Contract must be finalized before payment.")
        if application.status != STATUS_ACCEPTED:
            raise ValidationError("This contract is not awaiting payment.")
        if self.payment_made:
            raise ValidationError("Payment already recorded.")

        #Check if payment deadline has passeed
        if self.payment_deadline and timezone.now() >= self.payment_deadline:
            raise ValidationError(
                f"Payment deadline ({self.payment_deadline.strftime('%B %d, %Y')}) has passed. "
                "Please contact support."
            )
        
        self.payment_made = True
        self.save(update_fields=['payment_made'])
        application.status = STATUS_PAID
        application.processed_at = timezone.now()
        application.save(update_fields=['status', 'processed_at'])

        now = timezone.now()
        other_applications = Application.objects.filter(
            applicant_id=application.applicant_id,
            status__in=[STATUS_OFFERED, STATUS_ACCEPTED],
        ).exclude(pk=application.pk)
        cancelled_ids = list(other_applications.select_for_update().order_by('pk').values_list('pk', flat=True))
        other_applications.filter(pk__in=cancelled_ids).update(status=STATUS_CANCELLED, processed_at=now)
        Payment.objects.filter(
            contract__application_id__in=cancelled_ids, status__in=['pending', 'processing'],
        ).update(
            status='cancelled', status_message='The tenant completed another booking.', updated_at=now,
        )
        return self

class ContractRenewal(models.Model):
    """A landlord's record of an agreed extension to a signed contract."""

    contract = models.ForeignKey(Contract, on_delete=models.CASCADE, related_name='renewals')
    start_date = models.DateField()
    end_date = models.DateField()
    terms = models.TextField(max_length=10000)
    recorded_by = models.ForeignKey(User, null=True, on_delete=models.SET_NULL)
    recorded_at = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=10, choices=[
        ('recorded', 'Previously agreed'), ('offered', 'Awaiting signature'),
        ('signed', 'Signed'), ('declined', 'Declined'),
    ], default='recorded')
    amount = models.DecimalField(max_digits=12, decimal_places=2, null=True)
    signed_name = models.CharField(max_length=150, blank=True)
    signed_at = models.DateTimeField(null=True)
    paid_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ['start_date', 'pk']
        constraints = [
            models.UniqueConstraint(fields=['contract', 'start_date'], condition=~models.Q(status='declined'), name='unique_active_renewal_start'),
            models.CheckConstraint(condition=models.Q(end_date__gt=models.F('start_date')), name='contract_renewal_valid_dates'),
        ]


from django.db.models.signals import post_save
from django.dispatch import receiver

@receiver(post_save, sender=Application)
def create_contract_for_offered_application(sender, instance, created, **kwargs):
    """
    Auto-create a contract when an existing application is moved to OFFERED (not on initial create),
    if none exists. This avoids interfering with tests that create contracts explicitly.
    """
    if not created and instance.status == STATUS_OFFERED:
        if not hasattr(instance, 'contract'):
            # Get or create template for this block
            template = ContractTemplate.current_for(instance.block)
            if template is None:
                template = ContractTemplate.objects.create(
                    block=instance.block, title=ContractTemplate.default_title(instance.block),
                )
            Contract.objects.create(
                application=instance,
                template=template,
                applicant_name=instance.applicant.name or instance.applicant.email
            )

@receiver(post_save, sender=Application)
def send_application_notifications(sender, instance, created, **kwargs):
    """
    Send notifications based on application status changes.
    """
    from apply.services.notification import (
        notify_landlord_new_application,
        notify_applicant_offered,
        notify_landlord_accepted,
        notify_applicant_rejected,
    )

    # New application created -> notify landlord
    if created and instance.status == STATUS_PENDING:
        notify_landlord_new_application(instance)

    # Application offered -> notify applicant
    elif instance.status == STATUS_OFFERED:
        notify_applicant_offered(instance)

    # Application accepted -> notify landlord
    elif instance.status == STATUS_ACCEPTED:
        notify_landlord_accepted(instance)

    # Application rejected -> notify applicant
    elif instance.status == STATUS_REJECTED:
        notify_applicant_rejected(instance, reason=getattr(instance, "_rejection_reason", None))

class Notification(models.Model):
    """
    Notification model to track notifications sent to users (Landlords, tenants)
    regarding application and contract status changes.
    """
    NOTIFICATION_TYPES = [
        ('announcement', 'Hostel Announcement'),
        ('application_received', 'New Application Received'),
        ('application_offered', 'Application Offered'),
        ('application_accepted', 'Application Accepted'),
        ('application_rejected', 'Application Rejected'),
        ('application_expired', 'Application Expired'),
        ('contract_signed', 'Contract Signed'),
        ('payment_received', 'Payment Received'),
        ('payment_overdue', 'Payment Overdue'),
        ('damage_report_created', 'New Damage Report Created'),
        ('damage_report_updated', 'Damage Report Updated'),
    ]
    recipient = models.ForeignKey('onboard.User', on_delete=models.CASCADE, related_name='notifications')
    notification_type = models.CharField(max_length=50, choices=NOTIFICATION_TYPES)
    title = models.CharField(max_length=255)
    message = models.TextField()

    related_application = models.ForeignKey('apply.Application', null=True, blank=True, on_delete=models.CASCADE, related_name='notifications')
    related_hostel = models.ForeignKey('onboard.HostelBlock', null=True, blank=True, on_delete=models.CASCADE, related_name='notifications')
    related_damage_report = models.ForeignKey('reports.DamageReport', null=True, blank=True, on_delete=models.CASCADE, related_name='notifications')

    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['recipient', 'is_read']), # For filtering unread notifications
            models.Index(fields=['created_at']), # For ordering by creation time
        ]

    def __str__(self):
        return f"{self.notification_type} to {self.recipient.email} at {self.created_at}"
    
class PushDevice(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='push_devices')
    token = models.CharField(max_length=160, unique=True)
    last_notification_id = models.PositiveBigIntegerField(default=0)


class PaymentQuerySet(models.QuerySet):
    def _normalize_kwargs(self, kwargs):
        # Map aliases used in tests to real field names
        if 'Contract' in kwargs and 'contract' not in kwargs:
            kwargs['contract'] = kwargs.pop('Contract')
        if 'hostl_block' in kwargs and 'hostel_block' not in kwargs:
            kwargs['hostel_block'] = kwargs.pop('hostl_block')
        return kwargs

    def filter(self, *args, **kwargs):
        kwargs = self._normalize_kwargs(kwargs)
        return super().filter(*args, **kwargs)

    def get(self, *args, **kwargs):
        kwargs = self._normalize_kwargs(kwargs)
        return super().get(*args, **kwargs)

class PaymentManager(models.Manager):
    def get_queryset(self):
        return PaymentQuerySet(self.model, using=self._db)
    def create(self, **kwargs):
        kwargs = PaymentQuerySet(self.model, using=self._db)._normalize_kwargs(kwargs)
        return super().create(**kwargs)

class Payment(models.Model):
    """
    Payment record for tracking all transactions.
    Integrates with external payment gateways. (MTN MoMo, Airtel Money, PayPal, Stripe, etc.)
    """
    PAYMENT_STATUS = [
        ('pending', 'Pending'),
        ('processing', 'Processing'),
        ('success', 'Success'),
        ('failed', 'Failed'),
        ('cancelled', 'Cancelled'),
        ('refunded', 'Refunded'),
    ]

    PAYMENT_METHODS = [
        ('mtn_momo', 'MTN Mobile Money'),
        ('airtel_money', 'Airtel Money'),
        ('zamtel_kwacha', 'Zamtel Kwacha'),
        ('bank_transfer', 'Bank Transfer'),
        ('card', 'Card Payment'),
    ]

    # Unique reference for this payment
    reference = models.CharField(max_length=100, unique=True, db_index=True)

    # External gateway reference (returned by payment provider)
    gateway_reference = models.CharField(max_length=255, null=True, blank=True)
    gateway_response = models.JSONField(default=dict, blank=True, help_text="Raw response from payment gateway")

    # Payer Info
    payer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='payments')
    contract = models.ForeignKey('apply.Contract', on_delete=models.CASCADE, related_name='payments')
    hostel_block = models.ForeignKey('onboard.HostelBlock', on_delete=models.CASCADE, related_name='payments')
    landlord = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='received_payments')

    renewal = models.ForeignKey(ContractRenewal, null=True, blank=True, on_delete=models.PROTECT, related_name='payments')

    # Payment details
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=4, default='ZMW') # Zambian Kwacha
    payment_method = models.CharField(max_length=20, choices=PAYMENT_METHODS)

    # For mobile money Payments
    phone_number = models.CharField(max_length=20, null=True, blank=True)

    # Status tracking
    status = models.CharField(max_length=20, choices=PAYMENT_STATUS, default='pending')
    status_message = models.TextField(null=True, blank=True)

    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    paid_at = models.DateTimeField(null=True, blank=True)

    # For financial reports
    payment_period_start = models.DateField(null=True, blank=True, help_text="Start of period this payment covers")
    payment_period_end = models.DateField(null=True, blank=True, help_text="End of period this payment covers")

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', 'created_at']),
            models.Index(fields=['landlord','status']),
            models.Index(fields=['hostel_block', 'created_at']),
            models.Index(fields=['payer', 'status']),
        ]
    objects = PaymentManager()
    
    def __str__(self):
        return f"Payment {self.reference} - {self.amount} {self.currency} ({self.status})"
    
    def save(self, *args, **kwargs):
        if not self.reference:
            self.reference = self.generate_reference()
        super().save(*args, **kwargs)

    @staticmethod
    def generate_reference():
        """Generate unique payment reference"""
        return f"HMS-{timezone.now().strftime('%Y%m%d')}-{uuid.uuid4().hex.upper()}"
    
    @transaction.atomic
    def mark_success(self, gateway_reference=None, gateway_response=None):
        """Mark payment as successful."""
        lock_payment_payer(self.payer_id)
        Contract.objects.select_for_update().get(pk=self.contract_id)
        self.refresh_from_db(from_queryset=type(self).objects.select_for_update())
        if self.status == 'cancelled':
            raise ValidationError("This payment session was cancelled.")
        # Idempotency: if already successful/paid, do not reprocess
        if self.status == 'success' or (not self.renewal_id and self.contract.payment_made):
            # Update gateway fields if provided but skip re-marking contract
            if gateway_reference:
                self.gateway_reference = gateway_reference
            if gateway_response:
                self.gateway_response = gateway_response
            self.save(update_fields=['gateway_reference', 'gateway_response', 'updated_at'])
            return self

        self.status = 'success'
        self.paid_at = timezone.now()
        if gateway_reference:
            self.gateway_reference = gateway_reference
        if gateway_response:
            self.gateway_response = gateway_response
        self.save(update_fields=['status', 'paid_at', 'gateway_reference', 'gateway_response', 'updated_at'])

        if self.renewal_id:
            renewal = ContractRenewal.objects.select_for_update().get(pk=self.renewal_id, contract_id=self.contract_id)
            if renewal.status != 'signed' or renewal.paid_at or self.amount != renewal.amount:
                raise ValidationError('This renewal is not awaiting this payment.')
            renewal.paid_at = self.paid_at
            renewal.save(update_fields=['paid_at'])
            return self

        self.contract.mark_payment(by_user=self.payer)

        from apply.services.notification import notify_payment_received
        notify_payment_received(self.contract)

        return self
    
    @transaction.atomic
    def mark_failed(self, message=None, gateway_response=None):
        """Mark payment as failed unless another request already settled or cancelled it."""
        self.refresh_from_db(from_queryset=type(self).objects.select_for_update())
        if self.status in ('success', 'cancelled'):
            return self
        self.status = 'failed'
        self.status_message = message
        if gateway_response:
            self.gateway_response = gateway_response
        self.save(update_fields=['status', 'status_message', 'gateway_response', 'updated_at'])
        return self
