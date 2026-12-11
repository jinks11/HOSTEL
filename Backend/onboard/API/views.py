from rest_framework import generics, status, filters
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated, IsAdminUser
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken, UntypedToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from rest_framework.throttling import ScopedRateThrottle
from django.contrib.auth.forms import PasswordResetForm
from ..models import User, HostelBlock
# MVP NOTE: Room & Bedspace models are commented out
# from ..models import Room, Bedspace
from .serializers import *
from ..permissions import *
# MVP NOTE: service is commented out - simple bedspace tracking at block level
# from ..service import assign_bedspace_to_user as assign_bedspace
from django.core import mail
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Avg, Count, Q
from onboard.models import HostelReview
from .hostel_reviews import review_summary
from django_filters.rest_framework import DjangoFilterBackend
from django.apps import apps
from rest_framework.parsers import JSONParser, MultiPartParser, FormParser


def _normalize_gender(value):
    if not value:
        return ""
    normalized = str(value).strip().lower()
    if normalized in ("m", "male", "boys", "boy"):
        return "male"
    if normalized in ("f", "female", "girls", "girl"):
        return "female"
    return normalized


def _allowed_gender_policies_for_user(user):
    if not user or not getattr(user, "is_authenticated", False):
        return None
    if getattr(user, "role", None) != "student":
        return None
    user_gender = _normalize_gender(getattr(user, "gender", None))
    allowed = {"co"}
    if user_gender in {"male", "female"}:
        allowed.add(user_gender)
    return allowed


def _gender_policy_label(policy):
    policy = _normalize_gender(policy)
    if policy == "male":
        return "Male only"
    if policy == "female":
        return "Female only"
    return "Co-boarding"

class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'login'


class CustomTokenRefreshView(TokenRefreshView):
    serializer_class = CustomTokenRefreshSerializer

class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]
    def get(self, request, *args, **kwargs):
        serializer = UserSignupSerializer(request.user)
        return Response(serializer.data)

class OnboardingOptionsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, *args, **kwargs):
        """
        Returns a small JSON structure describing required/optional fields based on user role.
        Client can use this to dynamically build onboarding forms.
        """
        # base fields any signup needs
        common_required = ["email", "name", "password", "confirm_password", "role"]
        # derive role choice from the User model (role field choices)
        try:
            role_choices = User._meta.get_field('role').choices
        except Exception:
            # fallback if field not found
            role_choices = [("student", "Student"), ("SuperAdmin", "Landlord"),]

        roles = {}
        for key, display in role_choices:
            if key == "student":
                roles[key] = {
                    "display": display,
                    "required_fields": common_required,
                    "optional_fields": [
                        "gender", "dob", "phone", "emergencyCont", "address", "profile_picture",
                        "university", "study_program", "studentid",
                    ]
                }
            elif key == "SuperAdmin":
                roles[key] = {
                    "display": display,
                    "required_fields": common_required + ["phone", "nrc_number", "landlord_signature"],
                    "optional_fields": ["gender"]
                }

        return Response({"roles": roles}, status=200)  

class LogoutView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request, *args, **kwargs):
        """Use the refresh token as the credential for revoking that session."""
        refresh_token = request.data.get("refresh")
        if not isinstance(refresh_token, str) or not refresh_token:
            return Response({"detail": "A refresh token is required."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            token = UntypedToken(refresh_token)
            if token.get("token_type") != RefreshToken.token_type:
                raise TokenError("Invalid token type")
        except TokenError:
            return Response({"detail": "Invalid or expired refresh token."}, status=status.HTTP_401_UNAUTHORIZED)

        # UntypedToken verifies the signature and expiry without checking the blacklist.
        # Revoking a previously blacklisted refresh token is safe to repeat.
        RefreshToken(refresh_token, verify=False).blacklist()
        return Response({"detail": "Logout successful."}, status=status.HTTP_200_OK)


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, *args, **kwargs):
        request.user = User.objects.select_for_update().get(pk=request.user.pk)
        serializer = ChangePasswordSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        user = request.user
        user.set_password(serializer.validated_data['new_password'])
        user.save(update_fields=['password'])
        user.password_reset_codes.filter(used=False).update(used=True)
        return Response({"detail": "Password changed successfully."}, status=status.HTTP_200_OK)


class DeleteAccountView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def delete(self, request, *args, **kwargs):
        from apply.models import Application, STATUS_ACCEPTED, STATUS_PAID

        user = User.objects.select_for_update().get(pk=request.user.pk)
        password = request.data.get('current_password')
        if not isinstance(password, str) or not password or len(password) > 4096 or not user.check_password(password):
            return Response({'detail': 'Enter your current password to delete your account.'}, status=400)

        owned_hostels = list(HostelBlock.objects.select_for_update().filter(landlord=user).values_list('pk', flat=True))
        active_bookings = Application.objects.filter(
            Q(applicant=user) | Q(block_id__in=owned_hostels),
            status__in=[STATUS_ACCEPTED, STATUS_PAID],
        ).exists()
        if active_bookings:
            return Response(
                {'detail': 'Resolve active bookings before deleting your account.'}, status=400,
            )

        user.delete()
        return Response({'detail': 'Account deleted successfully.'})



class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'password_reset_request'

    def post(self, request, *args, **kwargs):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        # Always return generic success
        return Response({"detail": "If this email is registered you will receive a reset code shortly"}, status=status.HTTP_200_OK)

class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'password_reset_code'

    def post(self, request, *args, **kwargs):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({"detail": "Password has been reset successfully."}, status=status.HTTP_200_OK)

class PasswordResetVerifyView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'password_reset_code'

    def post(self, request, *args, **kwargs):
        serializer = PasswordResetVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({"detail": "Code verified."}, status=status.HTTP_200_OK)

class MailOutboxView(APIView):
    """
    GET /api/debug/mail-outbox/
    Returns all emails currently in django.core.mail.outbox.
    Only works when DEBUG=True and EMAIL_BACKEND is set to 'django.core.mail.backends.locmem.EmailBackend'.
    """  
    permission_classes = [IsAdminUser]

    def get(self, request, *args, **kwargs):
        if not settings.DEBUG:
            return Response(
                {"detail": "Mail outbox view is only available in DEBUG mode."},
                status=status.HTTP_403_FORBIDDEN
            )
        outbox = getattr(mail, "outbox", [])
        data = []
        for msg in outbox:
            data.append(
                {
                    "subject": msg.subject,
                    "body": msg.body,
                    "from_email": msg.from_email,
                    "to": msg.to,
                }
            )
        return Response(data, status=status.HTTP_200_OK)
    
    
class HostelBlockListCreateView(generics.ListCreateAPIView):
    serializer_class = HostelBlockCreateSerializer
    permission_classes = [IsLandlordUser]

    def get_queryset(self):
        return HostelBlock.objects.filter(landlord=self.request.user)

    def perform_create(self, serializer):
        serializer.save(landlord=self.request.user)
    
class HostelBlockListView(generics.ListAPIView):
    queryset = HostelBlock.objects.all()
    serializer_class = HostelBlockSerializer
    permission_classes = [AllowAny]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['name', 'location']  # Add fields you want to filter
    search_fields = ['name', 'location']     # Add fields you want to search by

    def get(self, request, *args, **kwargs):
        """
        Return list of hostel blocks with:
          - id, name, location
          - available_bedspaces (from block-level tracking for MVP)
          - has_vacancy (boolean)
          - bedspace_price (from block model for MVP)
          - landlord contact info
          - is_in_wishlist (bool) if authenticated user
          - wishlist_count (total number of wishlists containing this block)
        """

        Wishlist = apps.get_model('onboard', 'Wishlist')
        blocks = HostelBlock.objects.select_related('landlord').order_by('name')
        allowed_policies = _allowed_gender_policies_for_user(request.user)
        if allowed_policies is not None:
            blocks = blocks.filter(gender_policy__in=allowed_policies)
        
        ratings = {
            row['block_id']: {
                'rating': round(row['rating'], 1),
                'review_count': row['review_count'],
            }
            for row in HostelReview.objects.filter(block__in=blocks.order_by()).order_by()
            .values('block_id').annotate(rating=Avg('rating'), review_count=Count('pk'))
        }
        wishlists = Wishlist.objects.filter(block__in=blocks.order_by())
        wishlist_counts = {
            row['block_id']: row['count']
            for row in wishlists.values('block_id').annotate(count=Count('pk'))
        }
        saved = set()
        if request.user.is_authenticated:
            saved = set(wishlists.filter(user=request.user).values_list('block_id', flat=True))

        data = []
        for block in HostelBlock.with_bedspace_counts(blocks):
            total_beds = block.total_bedspaces
            available_count = block.open_bedspaces
            min_price = block.bedspace_price

            # Get landlord info
            landlord = getattr(block, 'landlord', None)

            data.append({
                **ratings.get(block.pk, {'rating': None, 'review_count': 0}),
                "id": block.id,
                "name": getattr(block, "name", None),
                "location": getattr(block, "location", None),
                "room_count": getattr(block, "room_count", None),
                "total_bedspaces": total_beds,
                "available_bedspaces": available_count,
                "occupied_bedspaces": block.paid_count,
                "has_vacancy": available_count > 0,
                "min_price": min_price,
                "bedspace_price": min_price,  # Add bedspace_price for consistency
                "gender_policy": getattr(block, "gender_policy", "co"),
                "gender_policy_label": _gender_policy_label(getattr(block, "gender_policy", "co")),
                "landlord_name": getattr(landlord, 'name', None) if landlord else None,
                "landlord_email": getattr(landlord, 'email', None) if landlord else None,
                "landlord_phone": getattr(landlord, 'phone', None) if landlord else None,
                "wishlist_count": wishlist_counts.get(block.pk, 0),
                "is_in_wishlist": block.pk in saved,
                "latitude": block.latitude,
                "longitude": block.longitude,
                "hostel_images": hostel_photo_urls(block, request),
            })
        return Response(data, status=status.HTTP_200_OK, headers={'Cache-Control': 'private, no-store'})


class LandlordHostelBlockListView(generics.ListAPIView):
    """
    List only the hostel blocks owned by the authenticated landlord.
    Requires authentication - landlord can only see their own properties.
    """
    serializer_class = HostelBlockSerializer
    permission_classes = [IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['name', 'location']
    search_fields = ['name', 'location']

    def get_queryset(self):
        # Only return hostel blocks owned by the current user (landlord)
        return HostelBlock.objects.filter(landlord=self.request.user).order_by('name')

    def get(self, request, *args, **kwargs):
        """
        Return list of hostel blocks owned by the authenticated landlord with:
          - id, name, location, room_count
          - available_bedspaces, total_bedspaces, occupied_bedspaces
          - bedspace_price
          - hostel_images, hostel_feature_tags
        """
        data = []
        for block in HostelBlock.with_bedspace_counts(self.get_queryset()):
            total_beds = block.total_bedspaces
            available_count = block.open_bedspaces
            min_price = block.bedspace_price

            data.append({
                "id": block.id,
                "name": getattr(block, "name", None),
                "location": getattr(block, "location", None),
                "room_count": getattr(block, "room_count", None),
                "total_bedspaces": total_beds,
                "available_bedspaces": available_count,
                "occupied_bedspaces": block.paid_count,
                "outstanding_offers": block.offer_count,
                "signed_awaiting_payment": block.signed_count,
                "available_after_offers": available_count,
                "bedspace_price": min_price,
                "gender_policy": getattr(block, "gender_policy", "co"),
                "gender_policy_label": _gender_policy_label(getattr(block, "gender_policy", "co")),
                "latitude": block.latitude,
                "longitude": block.longitude,
                "hostel_images": hostel_photo_urls(block, request),
                "hostel_feature_tags": getattr(block, "hostel_feature_tags", []),
            })
        return Response(data, status=status.HTTP_200_OK, headers={'Cache-Control': 'private, no-store'})


class FinancialReportView(generics.GenericAPIView):
    permission_classes = [IsLandlordUser]

    def get(self, request, *args, **kwargs):
        # Placeholder for financial report logic
        report_data = {
            "total_revenue": 100000,
            "total_expenses": 50000,
            "net_profit": 50000
        }
        return Response(report_data, status=status.HTTP_200_OK)

class DamageReportView(generics.GenericAPIView):
    permission_classes = [IsLandlordUser]

    def get(self, request, *args, **kwargs):
        # Placeholder for damage report logic
        damage_reports = [
            {"id": 1, "description": "Broken window in Room 101", "status": "Pending"},
            {"id": 2, "description": "Leaking faucet in Room 202", "status": "In Progress"},
        ]
        return Response(damage_reports, status=status.HTTP_200_OK)
    
# Additional views for retrieving, updating, and deleting individual HostelBlocks, Rooms, and Bedspaces

class HostelBlockDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = HostelBlock.objects.all()
    serializer_class = HostelBlockSerializer
    # Allow anyone to GET (read-only), but restrict modifications to landlords who own the block or admins
    permission_classes = [IsOwnerOrAdmin]

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        return super().update(request, *args, **kwargs)

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.request.method in ('PUT', 'PATCH'):
            return queryset.select_for_update()
        return queryset

    def retrieve(self, request, *args, **kwargs):
        """Override to include is_in_wishlist field"""
        instance = self.get_object()
        allowed_policies = _allowed_gender_policies_for_user(request.user)
        if allowed_policies is not None and getattr(instance, "gender_policy", "co") not in allowed_policies:
            return Response({"detail": "Hostel block not found"}, status=status.HTTP_404_NOT_FOUND)

        serializer = self.get_serializer(instance)
        data = serializer.data
        data.update(review_summary(instance.reviews.all()))
        data['gender_policy_label'] = _gender_policy_label(data.get('gender_policy'))

        block = HostelBlock.with_bedspace_counts(HostelBlock.objects.filter(pk=instance.pk)).get()
        data['available_bedspaces'] = block.open_bedspaces
        data['has_vacancy'] = block.open_bedspaces > 0
        data['occupied_bedspaces'] = block.paid_count
        if block.total_bedspaces > 0 and block.paid_count >= block.total_bedspaces:
            data['occupancy_status'] = 'occupied'
        elif block.paid_count > 0:
            data['occupancy_status'] = 'partially_occupied'
        else:
            data['occupancy_status'] = 'vacant'

        # Add wishlist status
        try:
            Wishlist = apps.get_model('onboard', 'Wishlist')
            if Wishlist is not None and request.user.is_authenticated:
                data['is_in_wishlist'] = Wishlist.objects.filter(block=instance, user=request.user).exists()
            else:
                data['is_in_wishlist'] = False
        except Exception:
            data['is_in_wishlist'] = False
        
        return Response(data, headers={'Cache-Control': 'private, no-store'})

    def destroy(self, request, *args, **kwargs):
        """
        Prevent deleting a hostel block that has active or awaiting-payment tenancies,
        protecting occupied status and historical lease/payment records.
        """
        instance = self.get_object()
        try:
            Application = apps.get_model('apply', 'Application')
            if Application is not None and Application.objects.filter(
                block=instance,
                status__in=['PAID', 'ACCEPTED']
            ).exists():
                return Response(
                    {
                        "detail": (
                            "Cannot delete this property while it has active or awaiting-payment "
                            "tenancies. Resolve or cancel active tenancies first."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
        except (LookupError, ValueError):
            pass

        return super().destroy(request, *args, **kwargs)

class UserProfileView(generics.RetrieveUpdateAPIView):
    serializer_class = UserProfileUpdateSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = (MultiPartParser, FormParser, JSONParser)
    
    def get_object(self):
        user = self.request.user
        if self.request.method in ('PATCH', 'PUT'):
            return generics.get_object_or_404(User.objects.select_for_update(), pk=user.pk)
        return user

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        return super().update(request, *args, **kwargs)

    def retrieve(self, request, *args, **kwargs):
        """Override retrieve to include applications data"""
        instance = self.get_object()
        serializer = self.get_serializer(instance)
        data = serializer.data
        
        # Add applications for occupancy checking
        from apply.models import Application, Contract, STATUS_ACCEPTED, STATUS_OFFERED
        from apply.API.serializers import ApplicationDetailSerializer
        
        applications = Application.objects.filter(applicant=instance).select_related('block', 'block__landlord')
        app_serializer = ApplicationDetailSerializer(applications, many=True, context=self.get_serializer_context())
        data['applications'] = app_serializer.data
        data['can_manage_rooms'] = instance.managed_hostels.exists()

        # Derive current hostel assignment for tenant dashboard
        # Only show hostel if user has paid for the space
        block = None
        contract = Contract.objects.filter(
            application__applicant=instance,
            payment_made=True
        ).select_related('application__block', 'application__block__landlord').order_by('-updated_at', '-created_at').first()

        if contract and contract.application and contract.application.block:
            block = contract.application.block

        if block:
            images = hostel_photo_urls(block, request)
            first_image = images[0] if isinstance(images, list) and len(images) > 0 else None
            landlord = getattr(block, 'landlord', None)
            data['hostel'] = {
                'id': block.id,
                'name': getattr(block, 'name', None),
                'address': getattr(block, 'location', None),
                'location': getattr(block, 'location', None),
                'image': first_image,
                'manager_name': getattr(landlord, 'name', None),
                'landlord_id': getattr(landlord, 'id', None),
                'landlord_name': getattr(landlord, 'name', None),
                'landlord_email': getattr(landlord, 'email', None),
                'landlord_phone': getattr(landlord, 'phone', None),
                'caretaker_name': getattr(block, 'caretaker_name', None),
                'caretaker_phone': getattr(block, 'caretaker_phone', None),
            }
        else:
            data['hostel'] = None

        # Room assignment is not available in MVP (no Room/Bedspace models)
        data['room_number'] = None
        
        return Response(data)

class TenantRegisterView(generics.CreateAPIView):
    permission_classes = (AllowAny,)
    serializer_class = UserSignupSerializer
    parser_classes = (MultiPartParser, FormParser, JSONParser)

    def create(self, request, *args, **kwargs):
        raw = request.data
        data = {}
        if hasattr(raw, "lists"):
            for key, values in raw.lists():
                data[key] = values[-1] if isinstance(values, list) else values
        else:
            data = dict(raw)
        data["role"] = "student"

        serializer = self.get_serializer(data=data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        # Add user to Tenant group for compatibility with group-based checks.
        from django.contrib.auth.models import Group
        try:
            tenant_group, _ = Group.objects.get_or_create(name='Tenant')
            user.groups.add(tenant_group)
        except Exception as e:
            print(f"Error adding user to Tenant group: {e}")

        refresh = RefreshToken.for_user(user)
        return Response(
            {"detail": "Tenant registered successfully",
             "access": str(refresh.access_token),
             "refresh": str(refresh)},
            status=status.HTTP_201_CREATED,
        )

class LandlordRegisterView(generics.CreateAPIView):
    permission_classes = (AllowAny,)
    serializer_class = UserSignupSerializer
    parser_classes = (MultiPartParser, FormParser, JSONParser)

    def create(self, request, *args, **kwargs):
        raw = request.data
        data = {}
        if hasattr(raw, "lists"):
            for key, values in raw.lists():
                data[key] = values[-1] if isinstance(values, list) else values
        else:
            data = dict(raw)
        data["role"] = "SuperAdmin"

        serializer = self.get_serializer(data=data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        
        # Add user to Landlord group
        from django.contrib.auth.models import Group
        try:
            landlord_group, created = Group.objects.get_or_create(name='Landlord')
            user.groups.add(landlord_group)
        except Exception as e:
            print(f"Error adding user to Landlord group: {e}")
        
        refresh = RefreshToken.for_user(user)
        return Response(
            {"detail": "Landlord registered successfully",
             "access": str(refresh.access_token),
             "refresh": str(refresh)},
            status=status.HTTP_201_CREATED,
        )


class WishlistAddView(APIView):
    """Add a hostel block to user's wishlist"""
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        block_id = request.data.get('block_id')
        if not block_id:
            return Response({"detail": "block_id is required"}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            block = HostelBlock.objects.get(id=block_id)
        except HostelBlock.DoesNotExist:
            return Response({"detail": "Hostel block not found"}, status=status.HTTP_404_NOT_FOUND)

        allowed_policies = _allowed_gender_policies_for_user(request.user)
        if allowed_policies is not None and getattr(block, 'gender_policy', 'co') not in allowed_policies:
            return Response({"detail": "This hostel does not match your gender policy."}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            Wishlist = apps.get_model('onboard', 'Wishlist')
            wishlist_item, created = Wishlist.objects.get_or_create(user=request.user, block=block)
            if created:
                return Response({"detail": "Added to wishlist"}, status=status.HTTP_201_CREATED)
            else:
                return Response({"detail": "Already in wishlist"}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)


class WishlistRemoveView(APIView):
    """Remove a hostel block from user's wishlist"""
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        block_id = request.data.get('block_id')
        if not block_id:
            return Response({"detail": "block_id is required"}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            Wishlist = apps.get_model('onboard', 'Wishlist')
            wishlist_item = Wishlist.objects.get(user=request.user, block_id=block_id)
            wishlist_item.delete()
            return Response({"detail": "Removed from wishlist"}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"detail": "Not in wishlist"}, status=status.HTTP_404_NOT_FOUND)


class WishlistListView(APIView):
    """Get all hostel blocks in user's wishlist"""
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        try:
            Wishlist = apps.get_model('onboard', 'Wishlist')
            saved_ids = Wishlist.objects.filter(user=request.user).values('block_id')
            blocks = HostelBlock.objects.filter(pk__in=saved_ids)
            allowed_policies = _allowed_gender_policies_for_user(request.user)
            if allowed_policies is not None:
                blocks = blocks.filter(gender_policy__in=allowed_policies)

            data = []
            for block in HostelBlock.with_bedspace_counts(blocks):
                total_beds = block.total_bedspaces
                available_count = block.open_bedspaces
                min_price = block.bedspace_price

                data.append({
                    "id": block.id,
                    "name": getattr(block, "name", None),
                    "location": getattr(block, "location", None),
                    "room_count": getattr(block, "room_count", None),
                    "total_bedspaces": total_beds,
                    "available_bedspaces": available_count,
                    "occupied_bedspaces": block.paid_count,
                    "has_vacancy": available_count > 0,
                    "min_price": min_price,
                    "bedspace_price": min_price,
                    "gender_policy": getattr(block, "gender_policy", "co"),
                    "gender_policy_label": _gender_policy_label(getattr(block, "gender_policy", "co")),
                    "is_in_wishlist": True,  # Always true for wishlist items
                    "latitude": block.latitude,
                    "longitude": block.longitude,
                    "hostel_images": hostel_photo_urls(block, request),
                })
            
            return Response(data, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)