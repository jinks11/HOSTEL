"""
Domain models for user accounts, authentication codes, hostel blocks, and wishlists.
"""

from django.db import models
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from .validators import *
from django.db import transaction
from django.conf import settings
from django.utils import timezone
import secrets
from django.utils.crypto import constant_time_compare, salted_hmac
import uuid
from datetime import timedelta
import re

GENDER_CHOICES = [
        ('male', 'Male'),
        ('female', 'Female'),
    ]

POLICY_CHOICES = [
    ('co', 'Co-gender'),
    ('male', 'Male-only'),
    ('female', 'Female-only'),
]

def validate_nrc(value):
    """Validate Zambian National Registration Card (NRC) numbers (xxxxxx/xx/x or xx)."""
    pattern = r'^\d{6}/\d{2}/\d{1,2}$'
    if not re.match(pattern, value):
        raise ValidationError("NRC must be in the format xxxxxx/xx/xx")

class CustomUserManager(BaseUserManager):
    """Manager for the email-authenticated custom User model."""

    def create_user(self, email, password=None, **extra_fields):
        """Create and save a regular user authenticated by normalized email."""
        # Ensure email is provided
        if not email:
            raise ValueError('The Email field must be set')
        email = self.normalize_email(email)
        # Create user instance
        user = self.model(email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user
    
    def create_superuser(self, email, password=None, **extra_fields):
        """Create and save a superuser with SuperAdmin (Landlord) role defaults."""
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('role', 'SuperAdmin')

        if extra_fields.get('is_staff') is not True:
            raise ValueError('Superuser must have is_staff=True.')
        if extra_fields.get('is_superuser') is not True:
            raise ValueError('Superuser must have is_superuser=True.')
        
        return self.create_user(email, password, **extra_fields)

class User(AbstractBaseUser, PermissionsMixin):
    """
    Custom user account supporting both Tenant ('student') and Landlord ('SuperAdmin') roles.
    Uses email as the unique login identifier and stores profile, academic, and payout fields.
    """
    # Define possible roles for users
    ROLE_CHOICES = [
        ('student', 'Tenant'),
        ('SuperAdmin', 'Landlord'),
    ]

    NETWORK_CHOICES = [
        ('mtn', 'MTN'),
        ('airtel', 'Airtel'),
        ('zamtel', 'Zamtel')
    ]
    is_superuser = models.BooleanField(default=False)
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default='student')

    # Personal Information
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=255)
    dob = models.DateField(null=True, blank=True)
    gender = models.CharField(max_length=10, choices=GENDER_CHOICES, null=True, blank=True)
    phone = models.CharField(max_length=20, null=True, blank=True)
    emergencyCont = models.CharField(max_length=20, null=True, blank=True)
    emergencyName = models.CharField(max_length=100, null=True, blank=True)
    address = models.CharField(max_length=255, null=True, blank=True)
    profile_picture = models.ImageField(upload_to='profile_pics/', null=True, blank=True, validators=[validate_image])
    nrc_number = models.CharField(max_length= 15, unique=True, null=True, blank=True, validators=[validate_nrc])
    landlord_signature = models.ImageField(upload_to='landlord_signatures/', null=True, blank=True, help_text="Landlord's digital signature for contracts")

    # School related information
    university = models.CharField(max_length=100, null=True, blank=True)
    studentid = models.ImageField(upload_to='student_IDs/', null=True, blank=True, validators=[validate_image])
    study_program = models.CharField(max_length=255, null=True, blank=True)

    # Payment Details
    mobile_network = models.CharField(max_length=20, choices=NETWORK_CHOICES, null=True, blank=True)
    mobile_money_number = models.CharField(max_length=20, null=True, blank=True)
    account_name = models.CharField(max_length=100, null=True, blank=True)

    bank_name = models.CharField(max_length=100, null=True, blank=True)
    bank_account_number = models.CharField(max_length=30, null=True, blank=True)
    account_holder_name = models.CharField(max_length=100, null=True, blank=True)
    

    in_app_notifications = models.BooleanField(default=True)
    email_notifications = models.BooleanField(default=True)

    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)

    # Assign custom manager
    objects = CustomUserManager()

    # Use email as the unique identifier for authentication
    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['name']

    def __str__(self):
        # String representation of the user
        return self.email  

    def has_perm(self, perm, obj=None):
        return self.is_superuser

    def has_module_perms(self, app_label):
        return self.is_superuser 

class PasswordResetCode(models.Model):
    """Short-lived 6-digit verification code issued for password reset flows."""
    user = models.ForeignKey("User", on_delete=models.CASCADE, related_name="password_reset_codes")
    code = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    used = models.BooleanField(default=False)
    failed_attempts = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["-created_at"]

    @classmethod
    def generate_for_user(cls, user, ttl_minutes=60):
        """Create a one-time numeric code (6 digits by default)"""
        raw = str(secrets.randbelow(10**6)).zfill(6)
        now = timezone.now()
        expires = now + timedelta(minutes=ttl_minutes)
        reset = cls.objects.create(user=user, code=cls.code_digest(user.pk, raw), expires_at=expires)
        return reset, raw

    @staticmethod
    def code_digest(user_id, raw):
        return salted_hmac('onboard.password_reset_code', f'{user_id}:{raw}', algorithm='sha256').hexdigest()

    def matches(self, raw):
        return constant_time_compare(self.code, self.code_digest(self.user_id, raw))
    
    def is_valid(self):
        return (not self.used) and (self.expires_at >= timezone.now())
    
    def mark_used(self):
        self.used = True
        self.save(update_fields=["used"])

class HostelBlock(models.Model):
    """
    Hostel property/block managed by a landlord.
    In the current MVP, bedspace capacity and availability are tracked directly on the block
    rather than in separate Room/Bedspace tables.
    """
    name = models.CharField(max_length=100)
    location = models.CharField(max_length=255)
    latitude = models.DecimalField(
        max_digits=9, decimal_places=6, null=True, blank=True,
        validators=[MinValueValidator(-90), MaxValueValidator(90)],
    )
    longitude = models.DecimalField(
        max_digits=9, decimal_places=6, null=True, blank=True,
        validators=[MinValueValidator(-180), MaxValueValidator(180)],
    )
    room_count = models.PositiveIntegerField(default=0)

    #New: Simple bedspace tracking for MVP
    total_bedspaces = models.PositiveIntegerField(default=0)
    available_bedspaces = models.PositiveIntegerField(default=0)
    bedspace_price = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)

    gender_policy = models.CharField(max_length=10, choices=POLICY_CHOICES, default='co')
    landlord = models.ForeignKey(User, on_delete=models.CASCADE)

    hostel_images = models.JSONField(default=list, blank=True) # store list of image URLs/paths (DB-agnostic)
    # If on Postgres only, ArrayField(models.URLField(...), size=5, blannk=True, default=list) is OK
    
    hostel_features = models.TextField(null=True, blank=True)
    hostel_feature_tags = models.JSONField(default=list, blank=True) # or ArrayField once we migrate to Postgres
    
    caretaker = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name='managed_hostels',
    )
    caretaker_name = models.CharField(max_length=120, blank=True, null=True)
    caretaker_phone = models.CharField(max_length=20, blank=True, null=True)
    proof_of_ownership = models.FileField(upload_to="ownership_docs/", null=True, blank=True)

    hostel_terms = models.TextField(null=True, blank=True) # terms and conditions (different from rules)
    rules = models.TextField(null=True, blank=True, help_text="Hostel-specific rules andrequlations set by the lanflord during onboarding")

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(latitude__isnull=True, longitude__isnull=True)
                    | models.Q(
                        latitude__isnull=False, longitude__isnull=False,
                        latitude__gte=-90, latitude__lte=90,
                        longitude__gte=-180, longitude__lte=180,
                    )
                ),
                name="hostel_coordinates_valid_pair",
            ),
        ]

    @classmethod
    def with_bedspace_counts(cls, queryset):
        from apply.models import STATUS_ACCEPTED, STATUS_OFFERED, STATUS_PAID

        return queryset.annotate(
            paid_count=models.Count('applications', filter=models.Q(applications__status=STATUS_PAID)),
            signed_count=models.Count('applications', filter=models.Q(applications__status=STATUS_ACCEPTED)),
            offer_count=models.Count('applications', filter=(
                models.Q(applications__status=STATUS_OFFERED)
                & (models.Q(applications__accept_deadline__isnull=True)
                   | models.Q(applications__accept_deadline__gte=timezone.now().date()))
            )),
        )

    @property
    def open_bedspaces(self):
        if not hasattr(self, 'offer_count'):
            block = self.with_bedspace_counts(type(self).objects.filter(pk=self.pk)).get()
            return block.open_bedspaces
        return max(0, self.total_bedspaces - self.paid_count - self.signed_count - self.offer_count)

    def has_available_space(self):
        return self.open_bedspaces > 0

    def decrement_bedspace(self):
        """Decrease available bedspace when someone accepts offer"""
        if self.available_bedspaces > 0:
            self.available_bedspaces -= 1
            self.save(update_fields=['available_bedspaces'])
            return True
        return False
    
    def increment_bedspace(self):
        """Increse available bedspaces when someone leaves (future use)"""
        if self.available_bedspaces < self.total_bedspaces:
            self.available_bedspaces += 1
            self.save(update_fields=['available_bedspaces'])
            return True
        return False

    def save(self, *args, **kwargs):
        """
        Override save to handle bedspace logic:
        - On creation: set available_bedspaces = total_bedspaces
        - On update of total_bedspaces: recalculate available_bedspaces = total_bedspaces - occupied_bedspaces
        """
        is_new = self.pk is None
        
        if is_new:
            # On creation: if available_bedspaces is not set, initialize it to total_bedspaces
            if self.available_bedspaces == 0 and self.total_bedspaces > 0:
                self.available_bedspaces = self.total_bedspaces
        else:
            # On update: if total_bedspaces changed, recalculate available_bedspaces
            try:
                old = HostelBlock.objects.get(pk=self.pk)
                if old.total_bedspaces != self.total_bedspaces:
                    # Calculate occupied bedspaces (count of PAID applications)
                    from apply.models import Application, STATUS_PAID
                    occupied = Application.objects.filter(
                        block=self,
                        status=STATUS_PAID
                    ).count()
                    # Recalculate available: total minus occupied, but don't exceed total
                    new_available = max(0, self.total_bedspaces - occupied)
                    self.available_bedspaces = new_available
            except HostelBlock.DoesNotExist:
                pass
        
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.name} ({self.available_bedspaces}/{self.total_bedspaces} available)"
    

class Room(models.Model):
    block = models.ForeignKey(HostelBlock, on_delete=models.CASCADE, related_name='rooms')
    label = models.CharField(max_length=60)

    class Meta:
        ordering = ['label', 'pk']
        constraints = [models.UniqueConstraint(fields=['block', 'label'], name='unique_hostel_room_label')]


class Bedspace(models.Model):
    room = models.ForeignKey(Room, on_delete=models.CASCADE, related_name='beds')
    label = models.CharField(max_length=60)

    class Meta:
        ordering = ['label', 'pk']
        constraints = [models.UniqueConstraint(fields=['room', 'label'], name='unique_room_bed_label')]


class HostelAnnouncement(models.Model):
    block = models.ForeignKey(HostelBlock, on_delete=models.CASCADE, related_name='announcements')
    author = models.ForeignKey(User, null=True, on_delete=models.SET_NULL)
    title = models.CharField(max_length=120)
    message = models.CharField(max_length=1500)
    created_at = models.DateTimeField(auto_now_add=True)


class HostelReview(models.Model):
    block = models.ForeignKey(HostelBlock, on_delete=models.CASCADE, related_name='reviews')
    tenant = models.ForeignKey(User, on_delete=models.CASCADE, related_name='hostel_reviews')
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    comment = models.CharField(max_length=1000, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-pk']
        constraints = [
            models.UniqueConstraint(fields=['block', 'tenant'], name='unique_hostel_review_per_tenant'),
            models.CheckConstraint(
                condition=models.Q(rating__gte=1, rating__lte=5),
                name='hostel_review_rating_from_one_to_five',
            ),
        ]


class Wishlist(models.Model):
    """Bookmark linking a tenant user to a saved HostelBlock."""
    user = models.ForeignKey(User, related_name='wishlist', on_delete=models.CASCADE)
    block = models.ForeignKey(HostelBlock, related_name='wishlisted_by', on_delete=models.CASCADE)

    class Meta:
        unique_together = ('user', 'block')  # Prevent duplicate wishlist entries

    def __str__(self):
        return f"{self.user.email} - {self.block.name}"


class CaretakerInvitation(models.Model):
    """A landlord-issued invitation for a caretaker to manage a hostel block.

    The landlord creates an invitation with an email and a token. The invitee
    can accept it by signing up (if they don't have an account) or by logging
    in (if they already have one). Acceptance assigns them as the block's
    caretaker.
    """
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('accepted', 'Accepted'),
        ('expired', 'Expired'),
        ('cancelled', 'Cancelled'),
    ]

    hostel_block = models.ForeignKey(
        HostelBlock, on_delete=models.CASCADE, related_name='caretaker_invitations',
    )
    landlord = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='caretaker_invitations_sent',
    )
    email = models.EmailField()
    token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['token']),
            models.Index(fields=['email', 'status']),
            models.Index(fields=['hostel_block', 'status']),
        ]

    def is_valid(self):
        return self.status == 'pending' and self.expires_at >= timezone.now()

    def __str__(self):
        return f"Caretaker invitation {self.email} -> {self.hostel_block.name} ({self.status})"


class ApplicationRecommendation(models.Model):
    """A caretaker's recommendation (approve/reject) for an application on a block they manage.

    The landlord retains final decision authority; the recommendation is advisory.
    """
    RECOMMENDATION_CHOICES = [
        ('approve', 'Approve'),
        ('reject', 'Reject'),
    ]

    application = models.ForeignKey(
        'apply.Application', on_delete=models.CASCADE, related_name='caretaker_recommendations',
    )
    caretaker = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='application_recommendations',
    )
    recommendation = models.CharField(max_length=20, choices=RECOMMENDATION_CHOICES)
    reason = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('application', 'caretaker')
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['application', 'caretaker']),
        ]

    def __str__(self):
        return f"Recommendation {self.recommendation} by {self.caretaker.email} for app {self.application_id}"