"""
DRF serializers for JWT authentication, tenant/landlord registration, profile updates,
and hostel block management.
"""

from datetime import timedelta
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

from django.core.files.storage import default_storage
from django.db import transaction
from rest_framework import serializers
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer, TokenRefreshSerializer
from ..models import User, HostelBlock, PasswordResetCode, CaretakerInvitation, ApplicationRecommendation
# MVP NOTE: Room & Bedspace models are commented out
# from ..models import Room, Bedspace
from django.contrib.auth import authenticate
from  django.contrib.auth.password_validation import validate_password
from django.utils import timezone
from django.core.mail import send_mail
from django.conf import settings



class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        # included minimal claims for frontend routing
        token['role'] = getattr(user, 'role', None) or ('landlord' if getattr(user, 'is_landlord', False) else 'student')
        token['user_id'] = user.pk
        token['email'] = user.email
        return token

class CustomTokenRefreshSerializer(TokenRefreshSerializer):
    def validate(self, attrs):
        token = self.token_class(attrs['refresh'])
        JWTAuthentication().get_user(token)
        return super().validate(attrs)


class UserSignupSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=True, style={'input_type': 'password'})
    password2 = serializers.CharField(write_only=True, required=True, style={'input_type': 'password'})
    confirm_password = serializers.CharField(write_only=True, required=False)
    class Meta:
        model = User
        fields = ['name', 'gender', 'dob', 'email', 'phone', 'emergencyCont', 'emergencyName',
                  'address', 'nrc_number', 'university', 'study_program', 'studentid', 'profile_picture', 'role', 'landlord_signature',
                  'mobile_network', 'mobile_money_number', 'account_name','account_holder_name',
                    'bank_name', 'bank_account_number',
                  'password', 'password2', 'confirm_password'
                  ]
    
    def to_internal_value(self, data):
        d = dict(data)
        d.setdefault("password2", d.get("confirm_password"))
        d.setdefault("address", d.get("residence"))
        d.setdefault("emergencyName", d.get("emergency_contact_name"))
        d.setdefault("emergencyCont", d.get("emergency_contact_phone"))
        d.setdefault("nrc_number", d.get("nrc"))
        d.setdefault("university", d.get("institution"))
        d.setdefault("study_program", d.get("program"))
        d.setdefault("profile_picture", d.get("profile_image"))
        d.setdefault("studentid", d.get("student_id_image"))
        return super().to_internal_value(d)

    def validate(self, attrs):
        pw = attrs.get("password")
        pw2 = attrs.get("password2") or attrs.get("confirm_password")
        if not pw:
            raise serializers.ValidationError({"password": "This field is required."})
        if pw != pw2:
            raise serializers.ValidationError({"password2": "Passwords do not match."})
        
        # if registering as landlord, require signature + nrc, phone
        if attrs.get("role") == "SuperAdmin":
            if not attrs.get("landlord_signature"):
                raise serializers.ValidationError({"landlord_signature": "Landlord signature is required for landlord registration."})
            if not attrs.get("nrc_number"):
                raise serializers.ValidationError({"nrc_number": "NRC number is required for landlord registration."})
            if not attrs.get("phone"):
                raise serializers.ValidationError({"phone": "Phone number is required for landlord registration."})
        validate_password(pw)

        return super().validate(attrs)
    
    def create(self, validated):
        validated.pop('password2', None)
        validated.pop('confirm_password', None)
        return User.objects.create_user(**validated)


class UserProfileUpdateSerializer(serializers.ModelSerializer):
    """
    Serializer for updating user profile information (excludes password fields).
    Used for PATCH/PUT requests to the profile endpoint.
    Properly handles partial updates and image deletion.
    """
    # Make file fields optional and allow null
    profile_picture = serializers.ImageField(required=False, allow_null=True)
    studentid = serializers.ImageField(required=False, allow_null=True)
    current_password = serializers.CharField(
        required=False, write_only=True, trim_whitespace=False, max_length=4096,
    )
    
    class Meta:
        model = User
        fields = ['name', 'gender', 'dob', 'email', 'phone', 'emergencyCont', 'emergencyName',
                  'address', 'nrc_number', 'university', 'study_program', 'studentid', 'profile_picture',
                  'mobile_network', 'mobile_money_number', 'account_name','account_holder_name',
                  'bank_name', 'bank_account_number', 'role', 'current_password'
                  ]
        read_only_fields = ('role',)
        extra_kwargs = {field: {'required': False} for field in fields}
    
    def to_internal_value(self, data):
        """Map frontend field names to backend field names and handle deletion flags"""
        # Don't convert to dict - keep as-is to preserve file objects
        d = data if hasattr(data, 'get') else dict(data)
        
        # Store deletion flags for later use in update()
        self._profile_picture_delete = d.get("profile_picture_delete") == "true"
        self._studentid_delete = d.get("studentid_delete") == "true"
        
        # Create a new dict for mapping while preserving actual files
        mapped_data = {}
        
        # Copy all fields, applying field name mappings
        for key, value in d.items():
            # Skip deletion flags
            if key in ("profile_picture_delete", "studentid_delete"):
                continue
            
    
            if key == "residence":
                mapped_data["address"] = value
            elif key == "emergency_contact_name":
                mapped_data["emergencyName"] = value
            elif key == "emergency_contact_phone":
                mapped_data["emergencyCont"] = value
            elif key == "nrc":
                mapped_data["nrc_number"] = value
            elif key == "institution":
                mapped_data["university"] = value
            elif key == "program":
                mapped_data["study_program"] = value
            elif key == "profile_image":
                mapped_data["profile_picture"] = value
            elif key == "student_id_image":
                mapped_data["studentid"] = value
            else:
                mapped_data[key] = value
        
        if mapped_data.get("dob") == "":
            mapped_data["dob"] = None
        if mapped_data.get("nrc_number") == "":
            mapped_data["nrc_number"] = None
        return super().to_internal_value(mapped_data)

    def validate(self, attrs):
        current_password = attrs.pop('current_password', '')
        if self.instance and attrs.get('email', self.instance.email) != self.instance.email:
            if not current_password or not self.instance.check_password(current_password):
                raise serializers.ValidationError({'current_password': 'Enter your current password to change your email address.'})
        if self.instance and self.instance.nrc_number:
            if attrs.get("nrc_number", self.instance.nrc_number) != self.instance.nrc_number:
                raise serializers.ValidationError({"nrc_number": "Contact support to correct your NRC number."})
        return attrs

    def update(self, instance, validated_data):
        """
        Custom update to handle image deletion and preserve existing images.
        """
        # Handle profile picture deletion
        if self._profile_picture_delete:
            if instance.profile_picture:
                instance.profile_picture.delete(save=False)
            instance.profile_picture = None
            validated_data.pop("profile_picture", None)
        else:
            # If profile_picture is None in validated_data (field was empty), remove it to preserve existing
            if validated_data.get("profile_picture") is None:
                validated_data.pop("profile_picture", None)
        
        # Handle student ID deletion
        if self._studentid_delete:
            if instance.studentid:
                instance.studentid.delete(save=False)
            instance.studentid = None
            validated_data.pop("studentid", None)
        else:
            # If studentid is None in validated_data (field was empty), remove it to preserve existing
            if validated_data.get("studentid") is None:
                validated_data.pop("studentid", None)
        
        email_changed = validated_data.get('email', instance.email) != instance.email
        user = super().update(instance, validated_data)
        if email_changed:
            user.password_reset_codes.filter(used=False).update(used=True)
        return user



#PasswordSetupSerializer removed - Signup uses password + password2 in UserSignupSerializer.
# If Dr.Muke will later need a password-reset-confirm endpoint, reintroduce a minimal serializer that
# validates password and confirm_password and Django's password reser token

class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(required=True, write_only=True, style={'input_type': 'password'})
    new_password = serializers.CharField(required=True, write_only=True, style={'input_type': 'password'})
    confirm_password = serializers.CharField(required=True, write_only=True, style={'input_type': 'password'})

    def validate_old_password(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError("Old password is not correct.")
        return value

    def validate(self, attrs):
        if attrs['new_password'] != attrs['confirm_password']:
            raise serializers.ValidationError({"confirm_password": "New passwords do not match."})
        #Validate strength
        validate_password(attrs['new_password'], user=self.context['request'].user)
        return attrs
    
RESET_CODE_MAX_ATTEMPTS = 5
RESET_CODE_LIFETIME_MINUTES = 15
RESET_CODE_RESEND_MINUTES = 5
INVALID_RESET_CODE = {'code': 'Invalid or expired code.'}


def lock_reset_user(email):
    users = User.objects.select_for_update().filter(email__iexact=email, is_active=True)
    exact = users.filter(email=email).first()
    if exact is not None:
        return exact
    matches = list(users[:2])
    return matches[0] if len(matches) == 1 else None


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def save(self):
        with transaction.atomic():
            user = lock_reset_user(self.validated_data['email'])
            if user is None or not user.has_usable_password():
                return None
            recent = timezone.now() - timedelta(minutes=RESET_CODE_RESEND_MINUTES)
            codes = PasswordResetCode.objects.filter(user=user)
            if codes.filter(created_at__gte=recent).exists():
                return None
            codes.filter(used=False).update(used=True)
            reset, code = PasswordResetCode.generate_for_user(user, ttl_minutes=RESET_CODE_LIFETIME_MINUTES)

        send_mail(
            'Password reset code',
            f'Your password reset code is: {code}\nThis code expires at {reset.expires_at.isoformat()}.',
            settings.DEFAULT_FROM_EMAIL,
            [user.email],
            fail_silently=True,
        )
        return reset


class PasswordResetVerifySerializer(serializers.Serializer):
    email = serializers.EmailField()
    code = serializers.RegexField(r'^[0-9]{6}$', max_length=6)

    def save(self):
        with transaction.atomic():
            user = lock_reset_user(self.validated_data['email'])
            if user is not None:
                reset = user.password_reset_codes.filter(used=False).first()
                if reset is not None and reset.is_valid() and reset.failed_attempts < RESET_CODE_MAX_ATTEMPTS:
                    if reset.matches(self.validated_data['code']):
                        self.on_verified(user)
                        return user
                    reset.failed_attempts += 1
                    reset.save(update_fields=['failed_attempts'])
        raise serializers.ValidationError(INVALID_RESET_CODE)

    def on_verified(self, user):
        pass


class PasswordResetConfirmSerializer(PasswordResetVerifySerializer):
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)
    confirm_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        if attrs['new_password'] != attrs['confirm_password']:
            raise serializers.ValidationError({'confirm_password': 'Passwords do not match.'})
        return attrs

    def on_verified(self, user):
        password = self.validated_data['new_password']
        validate_password(password, user=user)
        user.set_password(password)
        user.save(update_fields=['password'])
        user.password_reset_codes.filter(used=False).update(used=True)


def hostel_photo_urls(block, request=None):
    """Resolve uploaded photo paths and older URLs saved with a local development origin."""
    images = block.hostel_images
    if not isinstance(images, list):
        return []
    if request is None:
        return images

    photo_prefix = f'{settings.MEDIA_URL}hostel_photos/'
    urls = []
    for image in images:
        if isinstance(image, str):
            try:
                stored_url = urlsplit(image)
            except ValueError:
                urls.append(image)
                continue
            if (
                stored_url.hostname in {'localhost', '127.0.0.1', '::1'}
                and stored_url.scheme in {'http', 'https'}
                and stored_url.path.startswith(photo_prefix)
            ):
                image = stored_url.path
            if image.startswith(settings.MEDIA_URL):
                image = request.build_absolute_uri(image)
        urls.append(image)
    return urls


class HostelBlockSerializer(serializers.ModelSerializer):
    landlord_name = serializers.CharField(source='landlord.name', read_only=True)
    landlord_email = serializers.CharField(source='landlord.email', read_only=True)
    landlord_phone = serializers.CharField(source='landlord.phone', read_only=True)
    
    class Meta:
        model = HostelBlock
        fields = [
            "id", "name", "location", "latitude", "longitude", "room_count",
            "total_bedspaces", "available_bedspaces", "bedspace_price", # New MVP fields
            "gender_policy",
            "landlord", "landlord_name", "landlord_email", "landlord_phone",
            "hostel_images", "hostel_features", "hostel_feature_tags",
            "caretaker_name", "caretaker_phone", "proof_of_ownership", "hostel_terms",
            "rules"
        ]
        read_only_fields = ['id', 'landlord', 'available_bedspaces', 'landlord_name', 'landlord_email', 'landlord_phone']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        data['hostel_images'] = hostel_photo_urls(instance, request)
        user = getattr(request, 'user', None)
        if getattr(user, 'pk', None) != instance.landlord_id and not getattr(user, 'is_staff', False):
            data.pop('proof_of_ownership', None)
        return data

    def validate(self, attrs):
        latitude = attrs.get('latitude', getattr(self.instance, 'latitude', None))
        longitude = attrs.get('longitude', getattr(self.instance, 'longitude', None))
        if (latitude is None) != (longitude is None):
            raise serializers.ValidationError({'latitude': 'Provide both coordinates or leave both empty.'})
        return super().validate(attrs)

    def validate_name(self, value):
        # Allow keeping the same name on update; otherwise ensure uniqueness
        qs = HostelBlock.objects.filter(name=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("A hostel block with this name already exists.")
        return value
    
    def validate_hostel_images(self, value):
        # value expected as list (JSONField)
        if value is None:
            return value
        if not isinstance(value, list):
            raise serializers.ValidationError("Hostel images must be a list of image URLs/files.")
        # Enforce minimum only on create; allow partial updates where images may be added incrementally
        if self.instance is None:
            if len(value) < 5:
                raise serializers.ValidationError("At least 5 images are required for the hostel block.")
        # Always enforce maximum
        if len(value) > 20:
            raise serializers.ValidationError("A maximum of 20 images are allowed for the hostel block.")
        return value
    
    def validate_room_count(self, value):
        if self.instance is not None and value < self.instance.rooms.count():
            raise serializers.ValidationError("Remove unused rooms before reducing the room count.")
        return value

    def validate_total_bedspaces(self, value):
        if self.instance is None:
            return value

        from onboard.models import Bedspace

        if Bedspace.objects.filter(room__block=self.instance).count() > value:
            raise serializers.ValidationError("Remove unused beds before reducing the bedspace capacity.")

        block = HostelBlock.with_bedspace_counts(HostelBlock.objects.filter(pk=self.instance.pk)).get()
        commitments = block.paid_count + block.signed_count + block.offer_count
        if value < commitments:
            raise serializers.ValidationError(
                f"Bedspace capacity cannot be reduced below {commitments} paid bookings, signed contracts, and active offers."
            )
        return value

    def validate_hostel_feature_tags(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError("Hostel feature tags must be a list of one-word tags.")
        for t in value:
            if not isinstance(t, str) or ' ' in t.strip():
                raise serializers.ValidationError("Each feature tag must be a single word string (e.g., wifi, solar).")
        return value
    
    def create(self, validated_data):
        #Auto-set available_bedspaces to total_bedspaces on creation
        if 'available_bedspaces' not in validated_data:
            validated_data['available_bedspaces'] = validated_data.get('total_bedspaces', 0)
        return super().create(validated_data)


HOSTEL_PHOTO_EXTENSIONS = {'JPEG': '.jpg', 'PNG': '.png', 'WEBP': '.webp'}


class CaretakerEmailField(serializers.EmailField):
    def run_validation(self, data=serializers.empty):
        email = super().run_validation(data)
        if email is None:
            return None
        owner = self.context['request'].user
        candidates = list(User.objects.filter(email__iexact=email, is_active=True).exclude(pk=owner.pk)[:2])
        if len(candidates) != 1:
            raise serializers.ValidationError('Enter the email of an existing active caretaker account.')
        return candidates[0]


class CaretakerInvitationSerializer(serializers.ModelSerializer):
    """Serializer for creating a caretaker invitation (landlord side)."""
    class Meta:
        model = CaretakerInvitation
        fields = ['id', 'hostel_block', 'email', 'token', 'status', 'expires_at', 'created_at']
        read_only_fields = ['id', 'token', 'status', 'expires_at', 'created_at']

    def validate_email(self, value):
        email = value.lower().strip()
        # Check there isn't already a pending invitation for this email + block
        block_id = self.initial_data.get('hostel_block')
        if block_id:
            from onboard.models import HostelBlock
            try:
                block = HostelBlock.objects.get(pk=block_id)
            except HostelBlock.DoesNotExist:
                raise serializers.ValidationError("Hostel block not found.")
            if CaretakerInvitation.objects.filter(
                hostel_block=block, email__iexact=email, status='pending'
            ).exists():
                raise serializers.ValidationError("A pending invitation already exists for this email on this hostel.")
        return email

    def validate(self, attrs):
        request = self.context.get('request')
        block_id = attrs.get('hostel_block')
        if not block_id:
            raise serializers.ValidationError({'hostel_block': 'Hostel block is required.'})
        try:
            block = HostelBlock.objects.get(pk=block_id)
        except HostelBlock.DoesNotExist:
            raise serializers.ValidationError({'hostel_block': 'Hostel block not found.'})
        if block.landlord_id != request.user.pk:
            raise serializers.ValidationError({'detail': 'You can only invite caretakers for hostels you manage.'})
        return attrs

    def create(self, validated_data):
        from datetime import timedelta
        from django.utils import timezone
        request = self.context['request']
        validated_data['landlord'] = request.user
        validated_data['expires_at'] = timezone.now() + timedelta(days=7)
        return super().create(validated_data)


class CaretakerInvitationListSerializer(serializers.ModelSerializer):
    """Serializer for listing caretaker invitations (landlord side)."""
    class Meta:
        model = CaretakerInvitation
        fields = ['id', 'email', 'token', 'status', 'expires_at', 'accepted_at', 'created_at']
        read_only_fields = fields


class CaretakerInvitationAcceptSerializer(serializers.Serializer):
    """Serializer for accepting a caretaker invitation (invitee side)."""
    token = serializers.UUIDField()

    def validate_token(self, value):
        from onboard.models import CaretakerInvitation
        try:
            invitation = CaretakerInvitation.objects.get(token=value)
        except CaretakerInvitation.DoesNotExist:
            raise serializers.ValidationError("Invalid invitation token.")
        if not invitation.is_valid():
            raise serializers.ValidationError("This invitation has expired, been accepted, or cancelled.")
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            if request.user.email.lower().strip() != invitation.email.lower().strip():
                raise serializers.ValidationError(
                    "This invitation was sent to a different email address. "
                    "Sign in with the invited email or create an account with that email."
                )
        return invitation


class ApplicationRecommendationSerializer(serializers.ModelSerializer):
    """Serialize recommendations for an application already scoped by the view."""
    reason = serializers.CharField(required=False, allow_blank=True, max_length=2000)

    class Meta:
        model = ApplicationRecommendation
        fields = ['id', 'application', 'recommendation', 'reason', 'created_at']
        read_only_fields = ['id', 'application', 'created_at']


class HostelBlockCreateSerializer(HostelBlockSerializer):
    caretaker_email = CaretakerEmailField(source='caretaker', required=False, write_only=True)
    uploaded_images = serializers.ListField(
        child=serializers.ImageField(), required=False, write_only=True, max_length=20,
    )

    class Meta(HostelBlockSerializer.Meta):
        fields = [*HostelBlockSerializer.Meta.fields, 'uploaded_images', 'caretaker_email']

    def validate_uploaded_images(self, images):
        for image in images:
            if image.image.format not in HOSTEL_PHOTO_EXTENSIONS:
                raise serializers.ValidationError("Upload JPEG, PNG, or WebP photos.")
            if image.size > settings.MAX_IMAGE_SIZE_MB:
                raise serializers.ValidationError("Each hostel photo must be 5 MB or smaller.")
        return images

    def validate_proof_of_ownership(self, document):
        if document is None:
            return document
        if Path(document.name).suffix.lower() == '.pdf':
            header = document.read(5)
            document.seek(0)
            if header != b'%PDF-':
                raise serializers.ValidationError("Upload a valid PDF document.")
            return document
        image = serializers.ImageField().run_validation(document)
        if image.image.format not in HOSTEL_PHOTO_EXTENSIONS:
            raise serializers.ValidationError("Upload a PDF, JPEG, PNG, or WebP document.")
        return image

    def validate(self, attrs):
        if 'uploaded_images' in attrs:
            count = len(attrs['uploaded_images']) + len(attrs.get('hostel_images') or [])
            if not 5 <= count <= 20:
                raise serializers.ValidationError({'uploaded_images': 'Upload between 5 and 20 photos.'})
        return super().validate(attrs)

    def create(self, validated_data):
        images = validated_data.pop('uploaded_images', [])
        saved_paths = []
        try:
            if images:
                urls = list(validated_data.get('hostel_images') or [])
                for image in images:
                    extension = HOSTEL_PHOTO_EXTENSIONS[image.image.format]
                    path = default_storage.save(f'hostel_photos/{uuid4().hex}{extension}', image)
                    saved_paths.append(path)
                    urls.append(default_storage.url(path))
                validated_data['hostel_images'] = urls

            document = validated_data.get('proof_of_ownership')
            if document:
                extension = HOSTEL_PHOTO_EXTENSIONS[document.image.format] if hasattr(document, 'image') else '.pdf'
                path = default_storage.save(f'ownership_docs/{uuid4().hex}{extension}', document)
                saved_paths.append(path)
                validated_data['proof_of_ownership'] = path

            return super().create(validated_data)
        except Exception:
            for path in saved_paths:
                default_storage.delete(path)
            raise
