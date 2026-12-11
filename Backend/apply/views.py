from django.utils import timezone
from django.forms import ValidationError as DjangoValidationError
from django.shortcuts import get_object_or_404
from django.db import transaction
from django.db.models import Count, Prefetch, Q, Sum
from django.db.models.functions import TruncMonth, TruncYear
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from rest_framework import generics, serializers, status
from rest_framework.views import APIView

from django.conf import settings

from .models import Application, Payment, Contract, STATUS_MOVED_OUT, STATUS_PAID, lock_payment_payer
from apply.API.serializers import ApplicationCreateSerializer, ApplicationDetailSerializer, PaymentInitiateSerializer, PaymentSerializer, PaymentHistorySerializer
from apply.services.payment_gateway import payment_gateway
from apply.services.notification import send_notification
from onboard.permissions import *
from onboard.models import HostelBlock
from onboard.validators import validate_image
from onboard.API.views import _allowed_gender_policies_for_user
from .models import Application, ContractTemplate, Contract, GroupApplication, STATUS_PENDING, STATUS_OFFERED, STATUS_ACCEPTED, STATUS_CANCELLED, STATUS_EXPIRED, Notification
from .API.serializers import *
from onboard.permissions import IsLandlordUser
from .utils import html_to_pdf_and_attach, render_contract_html

from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
import json
import logging

# Create your views here.

def _is_block_manager(user, block):
    return user.is_superuser or block.landlord_id == user.pk

class ApplicationCreateView(generics.CreateAPIView):
    """Students create block-level applications."""
    permission_classes = [IsStudentUser]
    serializer_class = ApplicationCreateSerializer
    queryset = Application.objects.all()

    @transaction.atomic
    def perform_create(self, serializer):
        block = get_object_or_404(HostelBlock.objects.select_for_update(), pk=serializer.validated_data['block'].pk)
        allowed_policies = _allowed_gender_policies_for_user(self.request.user)
        if allowed_policies is not None and block.gender_policy not in allowed_policies:
            raise serializers.ValidationError({'block': 'This hostel does not match your eligibility.'})
        serializer.validate({'block': block})
        application = serializer.save(applicant=self.request.user, block=block)
        _notify_application_submitted(application)


def _notify_application_submitted(application):
    block = application.block
    send_notification(
        recipient=application.applicant,
        notification_type='application_received',
        title='Application Submitted',
        message=f'You have applied for accommodation at {block.name}. Your application has been sent to the hostel landlord.',
        related_application=application,
        related_hostel=block,
    )


def _validate_group_member(block, member):
    allowed_policies = _allowed_gender_policies_for_user(member)
    if allowed_policies is not None and block.gender_policy not in allowed_policies:
        raise serializers.ValidationError({'detail': 'A group member does not meet this hostel’s gender policy.'})

    application = ApplicationCreateSerializer(data={'block': block.pk}, context={'applicant': member})
    application.is_valid(raise_exception=True)
    return application


class GroupApplicationListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsStudentUser]
    serializer_class = GroupApplicationSerializer

    def get_queryset(self):
        return GroupApplication.objects.filter(members=self.request.user).select_related('block').order_by('submitted_at')

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        block = get_object_or_404(HostelBlock.objects.select_for_update(), pk=serializer.validated_data['block'].pk)
        group = GroupApplication.objects.filter(block=block, organizer=request.user, submitted_at__isnull=True).first()
        if group is not None:
            return Response(self.get_serializer(group).data)

        _validate_group_member(block, request.user)
        group = GroupApplication.objects.create(block=block, organizer=request.user)
        group.members.add(request.user)
        return Response(self.get_serializer(group).data, status=status.HTTP_201_CREATED)


class GroupApplicationDetailView(generics.GenericAPIView):
    permission_classes = [IsStudentUser]
    serializer_class = GroupApplicationSerializer

    def get(self, request, pk):
        group = get_object_or_404(GroupApplication.objects.select_related('block'), pk=pk)
        return Response(self.get_serializer(group).data)

    @transaction.atomic
    def post(self, request, pk):
        group = get_object_or_404(GroupApplication.objects.select_for_update(), pk=pk)
        action = request.data.get('action')
        is_organizer = group.organizer_id == request.user.pk

        if action == 'submit' and not is_organizer:
            return Response({'detail': 'Only the organizer can submit this group.'}, status=status.HTTP_403_FORBIDDEN)
        if group.submitted_at:
            if action == 'submit':
                return Response(self.get_serializer(group).data)
            raise serializers.ValidationError({'detail': 'This group has already submitted its applications.'})

        if action == 'join':
            _validate_group_member(group.block, request.user)
            group.members.add(request.user)
        elif action == 'leave':
            if is_organizer:
                raise serializers.ValidationError({'detail': 'The organizer cannot leave the group.'})
            group.members.remove(request.user)
        elif action == 'submit':
            self.submit_group(group)
        else:
            raise serializers.ValidationError({'detail': 'Use join, leave, or submit.'})

        return Response(self.get_serializer(group).data)

    def submit_group(self, group):
        block = get_object_or_404(HostelBlock.objects.select_for_update(), pk=group.block_id)
        members = list(group.members.order_by('pk'))
        if len(members) < 2:
            raise serializers.ValidationError({'detail': 'At least two students must join before you can submit.'})
        if block.open_bedspaces < len(members):
            raise serializers.ValidationError({'detail': 'This hostel does not have enough available bedspaces for the group.'})

        for member in members:
            serializer = _validate_group_member(block, member)
            application = serializer.save(applicant=member, block=block, group=group)
            _notify_application_submitted(application)

        group.submitted_at = timezone.now()
        group.save(update_fields=['submitted_at'])

class UserApplicationListView(generics.ListAPIView):
    """List applications made by the authenticated user."""
    permission_classes = [IsAuthenticated]
    serializer_class = ApplicationDetailSerializer

    def get_queryset(self):
        return Application.objects.filter(applicant = self.request.user).order_by("-created_at")
    
class LandlordApplicationListView(generics.ListAPIView):
    """
    List all applications for blocks managed by the authenticated landlord.
    Supports optional `?block=` / `?block_id=` and `?status=` query parameters.
    """
    permission_classes = [IsAuthenticated, IsLandlordUser]
    serializer_class = LandlordApplicationDetailSerializer

    def get_queryset(self):
        user = self.request.user
        if not getattr(user, "is_authenticated", False):
            return Application.objects.none()
        # blocks managed by this user
        blocks = HostelBlock.objects.filter(landlord=user)
        qs = Application.objects.filter(block__in=blocks).select_related("applicant", "block").prefetch_related(
            "caretaker_recommendations__caretaker",
        )

        block_id = self.request.query_params.get("block") or self.request.query_params.get("block_id")
        if block_id:
            qs = qs.filter(block_id=block_id)

        status_param = self.request.query_params.get("status")
        if status_param:
            statuses = [s.strip().upper() for s in status_param.split(",") if s.strip()]
            if statuses:
                qs = qs.filter(status__in=statuses)

        return qs.order_by("-created_at")
    
class ApplicantProfileView(generics.RetrieveAPIView):
    """
    Landlord views detailed profile of an applicant from their application.
    Permission: Only landlord managing the block can view.
    """
    permission_classes = [IsLandlordUser]
    serializer_class = ApplicantProfileSerializer

    def get_object(self):
        application_id = self.kwargs.get('application_id')
        application = get_object_or_404(Application, pk=application_id)

        # Verify landlord manages this block
        if not _is_block_manager(self.request.user, application.block):
            self.permission_denied(self.request, message="You don't manage this block.")

        return application.applicant
    
class ApplicationReviewView(generics.GenericAPIView):
    """
    Landlord/block manager can offer or reject applications.

    POST body:
    - action: "offer" or "reject"
    - accept_deadline: ISO datetime string (required if action == "offer")
    - reason: (optional, if action == "reject")
    """
    permission_classes = [IsAuthenticated]
    serializer_class = ApplicationDetailSerializer

    @transaction.atomic
    def post(self, request, pk, *args, **kwargs):
        app = get_object_or_404(Application.objects.select_for_update(), pk=pk)
        block = app.block # application is block-level now

        if not _is_block_manager(request.user, block):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        
        action = (request.data.get("action") or "").lower()
        if action == "offer":
            accept_deadline = request.data.get("accept_deadline")
            if not accept_deadline:
                return Response({"detail": "accept_deadline is required for approval."}, status=status.HTTP_400_BAD_REQUEST)
            try:
                from django.utils.dateparse import parse_date
                from datetime import datetime, time

                #parse data string (expect "YYYY-MM-DD")
                deadline_date = parse_date(accept_deadline)
                if deadline_date is None:
                    raise ValueError("Invalid date format. Expected YYYY-MM-DD.")
                
                # Convert date to datetime at the end of the day (23:59:59)
                deadline_dt = timezone.make_aware(
                    datetime.combine(deadline_date, time(23, 59, 59))
                )
            except Exception as exc:
                return Response({"detail": f"Invalid accept_deadline: {str(exc)}"}, status=status.HTTP_400_BAD_REQUEST)
            
            try:
                app.offer(by_user=request.user, accept_deadline=deadline_date)
            except Exception as exc:
                return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
            return Response({
                "detail": "Application offered successfully." ,
                "accept_deadline": deadline_date.isoformat()
            }, status=status.HTTP_200_OK)
        
        elif action == "reject":
            reason = request.data.get("reason", "")
            try:
                app.reject(by_user=request.user, reason=reason)
            except Exception as exc:
                return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
            return Response({"detail": "Application rejected"}, status=status.HTTP_200_OK)
        
        else:
            return Response({"detail": "Unknown action. Use 'offer' or 'reject'."}, status=status.HTTP_400_BAD_REQUEST)
        
class ApplicationAcceptView(generics.GenericAPIView):
    """
    Applicant accepts an offered application.
    Changes application status from OFFERED to ACCEPTED.
    """
    permission_classes = [IsAuthenticated]
    queryset = Application.objects.all()
    serializer_class = ApplicationDetailSerializer

    @transaction.atomic
    def post(self, request, pk, *args, **kwargs):
        application = get_object_or_404(Application.objects.select_for_update(), pk=pk)

        # Only the applicant can accept their own application
        if application.applicant != request.user:
            return Response({"detail": "Only the applicant can accept this offer."}, status=status.HTTP_403_FORBIDDEN)
        
        # Check if aplication is in OFFERED status
        if application.status != STATUS_OFFERED:
            return Response({"detail": "Application is not in OFFERED status."}, status=status.HTTP_400_BAD_REQUEST)
        
        # Check if accept_deadline has passed (compare date only)
        if application.accept_deadline:
            today = timezone.now().date()
            if today > application.accept_deadline:
                return Response(
                    {"detail": "The acceptance deadline has passed."},
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        try:
            # Call the accept method from the model
            application.accept(by_user=request.user)
            
            # Create a contract for the accepted application if it doesn't exist
            contract = None
            if not hasattr(application, 'contract'):
                contract = Contract.objects.create(
                    application=application,
                    applicant_name=request.user.name or request.user.email,
                )
            else:
                contract = application.contract

            from apply.services.notification import notify_landlord_accepted
            notify_landlord_accepted(application)
            
            return Response(
                {
                    "detail": "Application accepted successfully",
                    "application": ApplicationDetailSerializer(application).data,
                    "contract_id": contract.id if contract else None
                },
                status=status.HTTP_200_OK
            )
        except DjangoValidationError as e:
            return Response(
                {"detail": str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )
        except Exception as e:
            return Response(
                {"detail": f"Error accepting application: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

class ApplicationDeclineView(generics.GenericAPIView):
    """Let the applicant decline an offer and send the landlord their optional reason."""

    permission_classes = [IsAuthenticated]
    serializer_class = ApplicationDetailSerializer

    @transaction.atomic
    def post(self, request, pk):
        application = get_object_or_404(Application.objects.select_for_update(), pk=pk, applicant=request.user)
        if application.status == STATUS_CANCELLED:
            return Response(self.get_serializer(application).data)
        if application.status != STATUS_OFFERED:
            raise serializers.ValidationError({'detail': 'Only an outstanding offer can be declined.'})

        reason = serializers.CharField(max_length=1000, allow_blank=True).run_validation(request.data.get('reason', ''))
        contract = Contract.objects.filter(application=application).first()
        if contract and contract.immutable:
            raise serializers.ValidationError({'detail': 'A signed contract cannot be declined.'})

        application.withdraw()
        if contract:
            contract.delete()

        message = f'{request.user.name or request.user.email} declined the offer for {application.block.name}.'
        if reason:
            message += f' Reason: {reason}'
        send_notification(
            recipient=application.block.landlord,
            notification_type='application_rejected',
            title='Offer Declined',
            message=message,
            related_application=application,
            related_hostel=application.block,
        )
        return Response(self.get_serializer(application).data)


class ApplicationCancelView(generics.GenericAPIView):
    """
    Applicant can cancel their pending application.
    Only pending applications can be cancelled.
    Once cancelled, the user can reapply to the same hostel.
    """
    permission_classes = [IsAuthenticated]
    serializer_class = ApplicationDetailSerializer

    def post(self, request, pk, *args, **kwargs):
        application = get_object_or_404(Application, pk=pk)

        # Only the applicant can cancel their own application
        if application.applicant != request.user:
            return Response({"detail": "Only the applicant can cancel this application."}, status=status.HTTP_403_FORBIDDEN)
        
        # Only pending applications can be cancelled
        if application.status != STATUS_PENDING:
            return Response({"detail": f"Cannot cancel {application.get_status_display()} applications."}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            # Set status to cancelled
            application.status = STATUS_CANCELLED
            application.processed_at = timezone.now()
            application.save(update_fields=["status", "processed_at"])
            
            # Create notification for the applicant (tenant)
            hostel_block = application.block
            send_notification(
                recipient=request.user,
                notification_type='application_rejected',
                title='Application Cancelled',
                message=f'You have cancelled your application for {hostel_block.name}. You can reapply anytime if you change your mind.',
                related_application=application,
                related_hostel=hostel_block,
            )
            
            return Response(
                {
                    "detail": "Application cancelled successfully",
                    "application": ApplicationDetailSerializer(application).data
                },
                status=status.HTTP_200_OK
            )
        except Exception as e:
            return Response(
                {"detail": f"Error cancelling application: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
    
        
# ---- Contract filling (applicant enters data before finalization) ----
class ContractFillView(generics.UpdateAPIView):
    """
    Applicant fills editable contract fields (name, dates, duration, signature_text draft).
    Only applicant, and only while contract not immutable.
    PATCH/PUT body may include:
      applicant_name, start_date (YYYY-MM-DD), end_date (YYYY-MM-DD),
      stay_duration_months, signature_text
    """
    # Applicants may fill; rely on applicant-id check below rather than role-based blocker
    permission_classes = [IsAuthenticated]
    serializer_class = ContractFillSerializer
    queryset = Contract.objects.select_for_update()

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        contract = self.get_object()

        # Permission check
        if contract.application.applicant_id != request.user.pk:
            return Response({"detail": "Not authorized to fill contract for this application."}, status=status.HTTP_403_FORBIDDEN)
        if contract.immutable:
            return Response({"detail": "Contract is Finalized; cannot edit."}, status=status.HTTP_400_BAD_REQUEST)
        
        # Update contract fields
        serializer = self.get_serializer(contract, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)

        # Generate preview HTML WITHOUT landlord signature
        from .utils import render_contract_html
        preview_html = render_contract_html(contract, show_landlord_signature=False)

        return Response({
            "contract": ContractSerializer(contract).data,
            "preview_html": preview_html,
        }, status=status.HTTP_200_OK)

    def get_object(self):
        obj = super().get_object()
        # only applicant may fill/edit contract
        user = self.request.user
        if obj.application.applicant_id != user.pk:
            self.permission_denied(self.request, message="Not authorized to fill contract for this application.")
        if obj.immutable:
            self.permission_denied(self.request, message="Contract is immutable; cannot edit.")
        return obj
    
    def patch(self, request, *args, **kwargs):
        return self.update(request, *args, **kwargs)
    
    def put(self, request, *args, **kwargs):
        return self.update(request, *args, **kwargs)

# Landlord creates templates for a block they manage
class ContractTemplateCreateView(generics.CreateAPIView):
    permission_classes = [IsLandlordUser]
    serializer_class = ContractTemplateSerializer
    queryset = ContractTemplate.objects.all()

    def perform_create(self, serializer):
        if serializer.validated_data['block'].landlord_id != self.request.user.pk:
            self.permission_denied(self.request)
        serializer.save()

# List contract templates for blocks managed by the landlord
class ContractTemplateListView(generics.ListAPIView):
    permission_classes = [IsLandlordUser]
    serializer_class = ContractTemplateSerializer

    def get_queryset(self):
        block_id = self.request.query_params.get("block")
        qs = ContractTemplate.objects.filter(block__landlord=self.request.user)
        if block_id:
            qs = qs.filter(block_id=block_id)
        return qs.order_by("-created_at")

class HostelContractTemplateView(APIView):
    permission_classes = [IsLandlordUser]

    def get(self, request, pk):
        block = get_object_or_404(HostelBlock, pk=pk, landlord=request.user)
        template = ContractTemplate.current_for(block)
        return Response({
            'title': template.title if template else ContractTemplate.default_title(block),
            'hostel_terms': block.hostel_terms or '',
            'rules': block.rules or '',
        })

    @transaction.atomic
    def patch(self, request, pk):
        block = get_object_or_404(HostelBlock.objects.select_for_update(), pk=pk, landlord=request.user)
        serializer = HostelContractTemplateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        title = serializer.validated_data['title']
        template = ContractTemplate.current_for(block)
        if template is None:
            ContractTemplate.objects.create(block=block, title=title)
        elif template.title != title:
            template.title = title
            template.save(update_fields=['title', 'updated_at'])

        block.hostel_terms = serializer.validated_data['hostel_terms']
        block.rules = serializer.validated_data['rules']
        block.save(update_fields=['hostel_terms', 'rules'])
        return Response(serializer.data)


# Applicant views/creates contract for their approved application
class ContractDetailView(generics.RetrieveAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ContractSerializer
    queryset = Contract.objects.all()

    def get_object(self):
        obj = super().get_object()
        # only applicant or landlord may view/update (updates prevented once immutable)
        user = self.request.user
        if obj.application.applicant_id != user.pk and not _is_block_manager(user, obj.application.block):
            self.permission_denied(self.request, message="Not authorized to create contract for this application.")
        return obj

# Download contract PDF with proper headers
class ContractDownloadView(APIView):
    permission_classes = [IsAuthenticated]
    
    def get(self, request, pk):
        from django.http import FileResponse, Http404
        import os
        
        try:
            contract = Contract.objects.get(pk=pk)
        except Contract.DoesNotExist:
            raise Http404("Contract not found")
        
        # Check permissions
        user = request.user
        if (contract.application.applicant_id != user.pk and 
            not _is_block_manager(user, contract.application.block)):
            return Response(
                {"error": "Not authorized to download this contract"},
                status=status.HTTP_403_FORBIDDEN
            )
        
        if not contract.signed_document:
            return Response(
                {"error": "Contract PDF not available yet"},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Serve the file
        file_path = contract.signed_document.path
        if not os.path.exists(file_path):
            return Response(
                {"error": "Contract file not found on server"},
                status=status.HTTP_404_NOT_FOUND
            )
        
        response = FileResponse(
            open(file_path, 'rb'),
            content_type='application/pdf'
        )
        response['Content-Disposition'] = f'attachment; filename="contract_{contract.id}.pdf"'
        response['Cache-Control'] = 'private, no-store'
        return response
    
class ContractCreateView(generics.CreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ContractSerializer
    queryset = Contract.objects.all()

    def perform_create(self, serializer):
        # ensure creator is the applicant of the application
        application = serializer.validated_data.get("application")
        user = self.request.user
        if application.applicant_id != user.pk:
            self.permission_denied(self.request, message="Not authorized to create contract for this application.")
        
        # Check if application is in ACCEPTED status
        if application.status != STATUS_ACCEPTED:
            from rest_framework.exceptions import ValidationError
            raise ValidationError({"detail": f"Contract can only be created for ACCEPTED applications. Current status: {application.get_status_display()}"})
        
        # Check if contract already exists
        if hasattr(application, 'contract'):
            from rest_framework.exceptions import ValidationError
            raise ValidationError({"detail": "Contract already exists for this application."})
        
        serializer.save()
class ContractFinalizeView(generics.GenericAPIView):
    """
    Accept the tenant's signature, generate a PDF, and seal the contract.
    Only the applicant can sign the contract.
    """
    permission_classes =  [IsAuthenticated]
    serializer_class = ContractSerializer
    queryset = Contract.objects.all()

    @transaction.atomic
    def post(self, request, pk, *args, **kwargs):
        contract = get_object_or_404(Contract.objects.select_for_update(), pk=pk)
        user = request.user
        app_obj = get_object_or_404(Application.objects.select_for_update(), pk=contract.application_id)

        # permission check
        if app_obj.applicant_id != user.pk:
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        if contract.immutable:
            return Response({"detail": "Contract already finalized."}, status=status.HTTP_400_BAD_REQUEST)
        
        # Allow both OFFERED and ACCEPTED status 
        if app_obj.status not in [STATUS_OFFERED, STATUS_ACCEPTED]:
            return Response({"detail": f"Applicant must be in OFFERED or ACCEPTED to finalizing contract. Current status: {app_obj.get_status_display()}"}, status=status.HTTP_400_BAD_REQUEST)
        
        # Check deadline (accept_deadline is a DateField)
        if app_obj.accept_deadline:
            today = timezone.now().date()
            if today > app_obj.accept_deadline:
                return Response({"detail": "Offer has expired."}, status=status.HTTP_400_BAD_REQUEST)
        
        expected_revision = request.data.get('template_revision')
        app_obj.block = HostelBlock.objects.select_for_update().get(pk=app_obj.block_id)
        contract.application = app_obj
        if expected_revision is not None and expected_revision != contract.template_revision:
            return Response(
                {'detail': 'The contract template changed. Review the updated terms before signing.'},
                status=status.HTTP_409_CONFLICT,
            )

        # Expect signature_image upload (base64 or file)
        signature_image = request.FILES.get("signature_image")
        if not signature_image:
            return Response({"detail": "signature_image is required to finalize contract."}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            validate_image(signature_image)
        except DjangoValidationError as exc:
            return Response({"detail": exc.messages[0]}, status=status.HTTP_400_BAD_REQUEST)

        if not contract.start_date or not contract.end_date or contract.end_date <= contract.start_date:
            return Response({"detail": "Choose a start date and a later end date."}, status=status.HTTP_400_BAD_REQUEST)

        contract.stay_duration_months = Contract.duration_from_dates(contract.start_date, contract.end_date)

        try:
            # Save signature image
            contract.signature_image = signature_image
            contract.signed_at = timezone.now()
            contract.signed_by_applicant = True
            contract.save(update_fields=["signature_image", "signed_at", "signed_by_applicant", "stay_duration_months"])

            html_to_pdf_and_attach(contract)

            # Mark contract immutable (assignment is manual in MVP)
            contract.immutable = True
            contract.payment_deadline = contract.get_payment_deadline(timezone.now())
            contract.rent_total = contract.checkout_amount
            contract.save(update_fields=["immutable", "payment_deadline", "rent_total"])

            # Keep stored available_bedspaces in sync with Contract.finalize()
            app_obj.block.decrement_bedspace()

            # update application status to ACCEPTED
            app_obj.status = STATUS_ACCEPTED
            app_obj.processed_at = timezone.now()
            app_obj.save(update_fields=["status", "processed_at"])

            # Refresh contract to get all updated fields
            contract.refresh_from_db()

        except DjangoValidationError as ve:
            transaction.set_rollback(True)
            return Response({"detail": str(ve)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            import traceback
            import logging
            logger = logging.getLogger(__name__)
            transaction.set_rollback(True)
            logger.error(f"Contract finalization error: {traceback.format_exc()}")
            return Response({"detail": "Could not finalize the contract."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        
        return Response(ContractSerializer(contract).data, status=status.HTTP_200_OK)
    
class ContractPaymentView(generics.GenericAPIView):
    """
    Mark payment complete for a finalized contract.
    Only applicant can record payment. Auto-cancels other applications.
    """
    permission_classes = [IsAuthenticated]
    serializer_class = ContractSerializer
    queryset = Contract.objects.all()

    def post(self, request, pk, *args, **kwargs):
        if not payment_gateway.test_mode:
            return Response({"detail": "Use payment checkout to pay for this contract."}, status=403)
        contract = get_object_or_404(Contract, pk=pk)
        user = request.user

        if contract.application.applicant_id != user.pk:
            return Response({"detail": "Only applicant can record payment."}, status=status.HTTP_403_FORBIDDEN)
        
        try:
            with transaction.atomic():
                lock_payment_payer(user.pk)
                contract = Contract.objects.select_for_update().get(pk=contract.pk)
                if contract.payment_made:
                    raise DjangoValidationError("Payment already recorded.")
                amount = contract.checkout_amount
                payment = Payment.objects.create(
                    payer=user,
                    contract=contract,
                    hostel_block=contract.application.block,
                    landlord=contract.application.block.landlord,
                    amount=amount,
                    payment_method='bank_transfer',
                    payment_period_start=contract.start_date,
                    payment_period_end=contract.end_date,
                )
                payment.mark_success(gateway_reference=f"SIM-{payment.reference}")
                if contract.rent_total is None:
                    contract.rent_total = amount
                    contract.save(update_fields=['rent_total'])
                contract.payments.filter(status__in=['pending', 'processing']).update(
                    status='cancelled', updated_at=timezone.now(),
                )
        except DjangoValidationError as ve:
            return Response({"detail": str(ve)}, status=status.HTTP_400_BAD_REQUEST)
        
        return Response({"detail": "Payment recorded successfully."}, status=status.HTTP_200_OK)
    
class NotificationListView(generics.ListAPIView):
    """
    List all notifications for the authenticated user.
    Query params:
        - unread_only=true: Filter to unread notifications only
    """
    permission_classes = [IsAuthenticated]
    serializer_class = NotificationSerializer

    def get_queryset(self):
        qs = Notification.objects.filter(recipient=self.request.user)
        if self.request.query_params.get('unread_only') == 'true':
            qs = qs.filter(is_read=False)
        return qs.order_by('-created_at')
    
class NotificationMarkReadView(generics.GenericAPIView):
    """
    Mark notification(s) as read.
    POST body:
        - notification_ids: list of notification IDs to mark as read
        - OR mark_all: true to mark all notifications as read
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        notification_ids = request.data.get('notification_ids', [])
        mark_all = request.data.get('mark_all', False)

        if mark_all:
            count = Notification.objects.filter(
                recipient=request.user,
                is_read=False
            ).update(is_read=True)
            return Response({'detail': f'{count} notifications marked as read.'})
        
        if not notification_ids:
            return Response(
                {'detail': 'Provide notification_ids or select mark_all=true.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        count = Notification.objects.filter(
            recipient=request.user,
            id__in=notification_ids,
            is_read=False
        ).update(is_read=True)

        return Response({'detail': f'{count} notifications marked as read.'})
    
class NotificationCountView(generics.GenericAPIView):
    """
    Get count of unread notifications for the authenticated user.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        count = Notification.objects.filter(
            recipient=request.user,
            is_read=False
        ).count()
        return Response({'unread_count': count})
    
logger = logging.getLogger(__name__)

class PaymentInitiateView(APIView):
    """
    Initiate a payment for a finalized contract.
    POST: { contract_id, payment_method, phone_number (for mobile money) }
    """
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, *args, **kwargs):
        serializer = PaymentInitiateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        contract_id = serializer.validated_data['contract_id']
        payment_method = serializer.validated_data['payment_method']
        phone_number = serializer.validated_data.get('phone_number')

        lock_payment_payer(request.user.pk)
        contract = get_object_or_404(Contract.objects.select_for_update(), pk=contract_id)

        # Verify user is the applicant
        if contract.application.applicant != request.user:
            return Response(
                {"detail": "You can only pay for your own contracts."},
                status=status.HTTP_403_FORBIDDEN
            )
        renewal_id = serializer.validated_data.get('renewal_id')
        renewal = None
        if renewal_id:
            renewal = get_object_or_404(contract.renewals.select_for_update(), pk=renewal_id)
            if not payment_gateway.test_mode:
                raise serializers.ValidationError({'detail': 'Renewal checkout requires simulated payments.'})
            if renewal.status != 'signed' or renewal.paid_at or renewal.amount is None:
                raise serializers.ValidationError({'detail': 'This renewal is not awaiting payment.'})
            amount = renewal.amount
        else:
            if not contract.immutable or contract.payment_made or contract.application.status != STATUS_ACCEPTED:
                raise serializers.ValidationError({'detail': 'This contract is not awaiting payment.'})
            if contract.payment_deadline and timezone.now() >= contract.payment_deadline:
                raise serializers.ValidationError({'detail': 'The payment deadline has passed.'})
            amount = contract.checkout_amount

        if amount <= 0:
            raise serializers.ValidationError({'detail': 'The checkout amount must be greater than zero.'})

        existing = Payment.objects.filter(contract=contract, renewal=renewal, status__in=['pending', 'processing']).first()
        if existing and payment_gateway.test_mode and existing.amount != amount:
            existing.status = 'cancelled'
            existing.save(update_fields=['status', 'updated_at'])
            existing = None
        if existing:
            if existing.status == 'processing' or existing.created_at > timezone.now() - timedelta(minutes=30):
                payment_url = (
                    payment_gateway.simulation_url(existing)
                    if payment_gateway.test_mode else (existing.gateway_response or {}).get('payment_url')
                )
                if not payment_url and existing.status == 'pending' and not existing.gateway_reference:
                    payment_url = payment_gateway.initiate_payment(existing).get('payment_url')
                return Response({
                    "detail": "Existing payment session reused.",
                    "payment": PaymentSerializer(existing).data,
                    "payment_url": payment_url,
                })
            existing.status = 'cancelled'
            existing.save(update_fields=['status', 'updated_at'])

        payment = Payment.objects.create(
            payer=request.user,
            contract=contract,
            hostel_block=contract.application.block,
            landlord=contract.application.block.landlord,
            amount=amount,
            payment_method=payment_method,
            phone_number=phone_number,
            renewal=renewal,
            payment_period_start=renewal.start_date if renewal else contract.start_date,
            payment_period_end=renewal.end_date if renewal else contract.end_date,
        )

        gateway_result = payment_gateway.initiate_payment(payment)
        if gateway_result['success']:
            if not renewal and contract.rent_total is None:
                contract.rent_total = amount
                contract.save(update_fields=['rent_total'])
            payment.gateway_reference = gateway_result.get('gateway_reference')
            payment.status = 'processing'
            payment.gateway_response = {'payment_url': gateway_result.get('payment_url')}
            payment.save(update_fields=['gateway_reference', 'gateway_response', 'status', 'updated_at'])

            return Response({
                "detail": "Payment initiated successfully.",
                "payment": PaymentSerializer(payment).data,
                "payment_url": gateway_result.get('payment_url'),
            }, status=status.HTTP_201_CREATED)
        else:
            payment.status = 'failed'
            payment.status_message = gateway_result.get('message')
            payment.save(update_fields=['status', 'status_message', 'updated_at'])

            return Response({
                "detail": gateway_result.get('message', 'Failed to initiate payment.'),
            }, status=status.HTTP_400_BAD_REQUEST)
        
def settlement_matches(payment, amount, currency):
    try:
        paid_amount = Decimal(str(amount))
    except (InvalidOperation, ValueError):
        return False
    return paid_amount.is_finite() and paid_amount == payment.amount and currency == payment.currency


class PaymentWebhookView(APIView):
    
    permission_classes = [AllowAny]

    @transaction.atomic
    def post(self,request, *args, **kwargs):
        signature = request.headers.get('X-Webhook-Signature', '')

        # Verify webhook signature
        raw_body = request.body
        if not payment_gateway.verify_webhook_signature(raw_body, signature):
            logger.warning("Invalid webhook signature received")
            return Response({"detail": "Invalid signature"}, status=status.HTTP_401_UNAUTHORIZED)
        
        # Parse webhook payload
        try:
            if request.content_type == 'application/x-www-form-urlencoded':
                payload = request.POST.dict()
            else:
                payload = json.loads(raw_body) if isinstance(raw_body, bytes) else request.data
        except (json.JSONDecodeError, UnicodeDecodeError):
            return Response({"detail": "Invalid JSON payload"}, status=status.HTTP_400_BAD_REQUEST)
        
        if not isinstance(payload, dict):
            return Response({'detail': 'Invalid webhook payload.'}, status=400)
        data = payload.get('data')
        data = data if isinstance(data, dict) else {}
        reference = payload.get('reference') or data.get('reference')
        gateway_status = payload.get('status') or data.get('status')
        gateway_reference = payload.get('gateway_reference') or data.get('id')

        if not isinstance(reference, str) or not reference or len(reference) > 100:
            return Response({'detail': 'Invalid payment reference.'}, status=400)

        try:
            contract_id, payer_id = Payment.objects.values_list('contract_id', 'payer_id').get(reference=reference)
            lock_payment_payer(payer_id)
            contract = Contract.objects.select_for_update().get(pk=contract_id)
            payment = Payment.objects.select_for_update().get(reference=reference)
        except Payment.DoesNotExist:
            logger.error(f"Payment not found for reference: {reference}")
            return Response({"detail": "Payment not found"}, status=status.HTTP_404_NOT_FOUND)

        if contract.application.status == STATUS_EXPIRED:
            return Response({'detail': 'The payment deadline has passed.'}, status=status.HTTP_409_CONFLICT)

        # update payment based on status
        logger.info(f"Webhook received payment {reference}: status={gateway_status}")

        if payment.status in ('success', 'cancelled'):
            return Response({'detail': 'Already processed'})

        if gateway_status in ['success', 'successful', 'completed']:
            if not settlement_matches(payment, payload.get('amount', data.get('amount')),
                                      payload.get('currency', data.get('currency'))):
                return Response({'detail': 'Payment amount or currency did not match.'}, status=409)
            # Idempotency: avoid re-marking if already successful
            if payment.status == 'success' or (not payment.renewal_id and payment.contract.payment_made):
                logger.info(f"Payment {reference} already processed; skipping re-mark.")
                return Response({"detail": "Already processed"}, status=status.HTTP_200_OK)
            try:
                payment.mark_success(
                    gateway_reference=gateway_reference,
                    gateway_response=payload
                )
            except DjangoValidationError as exc:
                return Response({'detail': exc.messages[0]}, status=status.HTTP_409_CONFLICT)
            logger.info(f"Payment {reference} marked as successful")

        elif gateway_status in ['failed', 'failure', 'declined']:
            payment.mark_failed(
                message=payload.get('message', 'Payment failed'),
                gateway_response=payload
            )
            logger.info(f"Payment {reference} marked as failed")

        elif gateway_status in ['pending', 'processing']:
            payment.status = 'processing'
            payment.gateway_response = payload
            payment.save(update_fields=['status', 'gateway_response', 'updated_at'])

        return Response({"detail": "Webhook processed"}, status=status.HTTP_200_OK)
    
class PaymentVerifyView(APIView):
    """
    Manually verify payment status (called by frontend after redirect)
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, reference, *args, **kwargs):
        payment = get_object_or_404(Payment, reference=reference)

        # Verify user has access
        if payment.payer != request.user and payment.landlord != request.user:
            return Response({"detail": "Not Authorized."}, status=status.HTTP_403_FORBIDDEN)

        if payment.status in ['pending', 'processing']:
            gateway_result = payment_gateway.verify_payment(reference)

            if gateway_result.get('success') and gateway_result.get('status') == 'success':
                if gateway_result.get('reference') != payment.reference or not settlement_matches(
                    payment, gateway_result.get('amount'), gateway_result.get('currency'),
                ):
                    return Response({'detail': 'Payment verification did not match this checkout.'}, status=409)
                try:
                    payment.mark_success(
                        gateway_reference=gateway_result.get('gateway_reference'),
                        gateway_response=gateway_result
                    )
                except DjangoValidationError as exc:
                    return Response({'detail': exc.messages[0]}, status=status.HTTP_409_CONFLICT)
            elif gateway_result.get('status') in ['failed', 'declined']:
                payment.mark_failed(
                    message=gateway_result.get('message'),
                    gateway_response=gateway_result
                )
        return Response(PaymentSerializer(payment).data)
    
class PaymentSimulateView(APIView):
    """
    DEV ONLY: Simulate successful payment for testing. Remove in production
    """
    permission_classes = [AllowAny]

    def get_checkout(self, request, reference):
        payment = get_object_or_404(Payment, reference=reference)
        if request.user.pk != payment.payer_id and not payment_gateway.permits_simulation(
            payment, request.query_params.get('checkout'),
        ):
            from django.http import Http404
            raise Http404
        return payment

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response['Cache-Control'] = 'private, no-store'
        response['Referrer-Policy'] = 'no-referrer'
        return response

    def get(self, request, reference, *args, **kwargs):
        # Allow in debug or test mode (no credentials/gateway configured)
        if not payment_gateway.test_mode:
            return Response({"detail": "Not Available"}, status=status.HTTP_404_NOT_FOUND)
        
        payment = self.get_checkout(request, reference)

        from django.utils.html import escape
        html = f"""
        <html>
        <head>
            <title>Simulate Payment</title>
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <style>
                body {{ font-family: sans-serif; padding: 20px; max-width: 600px; margin: 0 auto; }}
                .card {{ border: 1px solid #ccc; padding: 20px; border-radius: 8px; }}
                .btn {{ padding: 10px 20px; color: white; border: none; border-radius: 4px; cursor: pointer; display: block; width: 100%; margin: 10px 0; font-size: 16px; }}
                .btn-success {{ background-color: #28a745; }}
                .btn-danger {{ background-color: #dc3545; }}
            </style>
        </head>
        <body>
            <div class="card">
                <h1>Test Payment Gateway</h1>
                <p><strong>Reference:</strong> {escape(payment.reference)}</p>
                <p><strong>Amount:</strong> {payment.amount} {escape(payment.currency)}</p>
                <p><strong>Hostel:</strong> {escape(payment.hostel_block.name)}</p>
                <form method="post">
                    <button type="submit" name="action" value="success" class="btn btn-success">Simulate Successful Payment</button>
                    <button type="submit" name="action" value="failed" class="btn btn-danger">Simulate Failed Payment</button>
                </form>
            </div>
        </body>
        </html>
        """
        from django.http import HttpResponse
        return HttpResponse(html)
    
    @staticmethod
    def checkout_result(request, reference, detail):
        if request.content_type == 'application/x-www-form-urlencoded' and request.query_params.get('checkout'):
            from django.http import HttpResponseRedirect
            from urllib.parse import quote

            url = f"{settings.FRONTEND_URL.rstrip('/')}/payment/complete/{quote(reference, safe='')}/"
            response = HttpResponseRedirect(url)
            response.status_code = 303
            return response
        return Response({'detail': detail})

    @transaction.atomic
    def post(self, request, reference, *args, **kwargs):
        if not payment_gateway.test_mode:
            return Response({"detail": "Not Available"}, status=status.HTTP_404_NOT_FOUND)
        
        payment = self.get_checkout(request, reference)
        lock_payment_payer(payment.payer_id)
        Contract.objects.select_for_update().get(pk=payment.contract_id)
        payment.refresh_from_db(from_queryset=Payment.objects.select_for_update())
        action = request.data.get('action') or request.POST.get('action')
        if action not in ('success', 'fail', 'failed'):
            return Response({'detail': 'Choose a payment outcome.'}, status=400)
        if payment.status not in ('pending', 'processing'):
            return self.checkout_result(request, reference, 'Payment already processed.')
        if action == 'success':
            try:
                if payment.amount != (payment.renewal.amount if payment.renewal_id else payment.contract.checkout_amount):
                    return Response({'detail': 'The checkout amount changed. Start a new payment.'}, status=409)
                payment.mark_success(gateway_reference=f"SIM-{reference}")
            except DjangoValidationError as exc:
                return Response({'detail': exc.messages[0]}, status=status.HTTP_409_CONFLICT)
            return self.checkout_result(request, reference, 'Payment marked as successful.')
        else:
            payment.mark_failed(message="Simulated failure.")
            return self.checkout_result(request, reference, 'Payment marked as failed.')
        

class TenantPaymentHistoryView(generics.ListAPIView):
    """
    List payment history for authenticated tenant user.
    """
    permission_classes = [IsAuthenticated]
    serializer_class = TenantPaymentHistorySerializer

    def get_queryset(self):
        return Payment.objects.filter(payer=self.request.user).select_related("hostel_block").order_by("-created_at")
    
class LandlordPaymentHistoryView(generics.ListAPIView):
    """
    List payments received by the landlord.
    Supports filtering by hostel_block, status, date range.
    """
    permission_classes = [IsLandlordUser]
    serializer_class = PaymentSerializer

    def get_queryset(self):
        qs = Payment.objects.filter(landlord=self.request.user)

        block_id = self.request.query_params.get('block_id')
        if block_id:
            qs = qs.filter(hostel_block_id=block_id)

        status_filter = self.request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status=status_filter)
        
        start_date = self.request.query_params.get('start_date')
        end_date = self.request.query_params.get('end_date')
        if start_date:
            qs = qs.filter(created_at__date__gte=start_date)
        if end_date:
            qs = qs.filter(created_at__date__lte=end_date)
        
        return qs.order_by('-created_at')

class FinancialReportView(APIView):
    """
    Supports monthly and yearly aggregation.
    """
    permission_classes = [IsLandlordUser]

    def get(self, request, *args, **kwargs):
        user = request.user

        # Get filter parameter
        block_id = request.query_params.get('block_id')
        period = request.query_params.get('period', 'monthly')  # 'monthly' or 'yearly'
        year = request.query_params.get('year', timezone.now().year)

        qs = Payment.objects.filter(
            landlord = user,
            status='success'
        )
        if block_id:
            qs = qs.filter(hostel_block_id=block_id)
        
        qs = qs.filter(paid_at__year=year)

        if period == 'yearly':
            aggregated = qs.annotate(
                period=TruncYear('paid_at')
            ).values('period').annotate(
                total_amount=Sum('amount'),
                payment_count=Count('id')
            ).order_by('period')
        else:
            aggregated = qs.annotate(
                period=TruncMonth('paid_at')
            ).values('period').annotate(
                total_amount=Sum('amount'),
                payment_count=Count('id')
            ).order_by('period')

        totals = qs.aggregate(
            total_revenue=Sum('amount'),
            total_payments=Count('id')
        )

        per_hostel = qs.values(
            'hostel_block__id',
            'hostel_block__name'
        ).annotate(
            total_amount=Sum('amount'),
            payment_count=Count('id')
        ).order_by('-total_amount')

        recent_payments = PaymentHistorySerializer(
            qs.order_by('-paid_at')[:10],
            many=True
        ).data

        return Response({
            'year': year,
            'period': period,
            'summary': {
                'total_revenue': totals['total_revenue'] or 0,
                'total_payments': totals['total_payments'] or 0,
                'currency': 'ZMW',
            },
            'breakdown_by_period': [
                {
                    'period': entry['period'],
                    'total_amount': entry['total_amount'],
                    'payment_count': entry['payment_count'],
                }
                for entry in aggregated
            ],
            'breakdown_by_hostel': [
                {
                    'hostel_block_id': entry['hostel_block__id'],
                    'hostel_block_name': entry['hostel_block__name'],
                    'total_amount': entry['total_amount'],
                    'payment_count': entry['payment_count'],
                }
                for entry in per_hostel
            ],
            'recent_payments': recent_payments
        })


class RentDueReportView(APIView):
    """Summarize initial and renewal rent charges and their recorded settlements."""
    permission_classes = [IsLandlordUser]

    def get(self, request, *args, **kwargs):
        block_id = request.query_params.get('block_id')
        contracts = Contract.objects.filter(
            application__block__landlord=request.user,
            application__status__in=[STATUS_ACCEPTED, STATUS_PAID, STATUS_MOVED_OUT, STATUS_EXPIRED],
            immutable=True,
        ).select_related(
            'application__applicant', 'application__block',
        ).annotate(
            received=Sum('payments__amount', filter=Q(payments__status='success', payments__renewal__isnull=True), default=0),
        ).prefetch_related(
            'renewals',
            Prefetch(
                'payments',
                queryset=Payment.objects.filter(status='success').only(
                    'contract_id', 'renewal_id', 'reference',
                ).order_by('paid_at', 'pk'),
                to_attr='rent_settlements',
            ),
        ).order_by('payment_deadline', 'pk')
        if block_id:
            contracts = contracts.filter(application__block_id=block_id)

        report = []
        now = timezone.now()
        for contract in contracts:
            application = contract.application
            block = application.block
            tenant = application.applicant
            received = contract.received
            amount_due = contract.checkout_amount
            if contract.payment_made and contract.rent_total is None and received:
                # Keep the settled charge for checkouts completed before full-stay pricing.
                amount_due = received

            references = {}
            for payment in contract.rent_settlements:
                references.setdefault(payment.renewal_id, []).append(payment.reference)

            due_date = contract.payment_deadline
            outstanding = 0
            if contract.payment_made:
                rent_status = 'paid'
            elif application.status == STATUS_EXPIRED:
                rent_status = 'expired'
            else:
                outstanding = max(amount_due - received, 0)
                rent_status = 'overdue' if due_date and now >= due_date and outstanding else 'due'

            report.append({
                'application_id': application.pk,
                'contract_id': contract.pk,
                'tenant_id': tenant.pk,
                'tenant_name': tenant.name,
                'tenant_email': tenant.email,
                'hostel_block_id': block.pk,
                'hostel_block_name': block.name,
                'amount_due': amount_due,
                'due_date': due_date,
                'amount_received': received,
                'payment_references': references.get(None, []),
                'outstanding_balance': outstanding,
                'is_overdue': rent_status == 'overdue',
                'rent_status': rent_status,
                'status': application.status,
                'start_date': contract.start_date,
                'end_date': contract.end_date,
            })

            initial = report[-1]
            for renewal in contract.renewals.all():
                if renewal.status != 'signed':
                    continue
                overdue = not renewal.paid_at and renewal.start_date < timezone.localdate(now)
                report.append({
                    **initial, 'renewal_id': renewal.pk, 'start_date': renewal.start_date,
                    'end_date': renewal.end_date, 'due_date': renewal.start_date,
                    'amount_due': renewal.amount, 'amount_received': renewal.amount if renewal.paid_at else 0,
                    'payment_references': references.get(renewal.pk, []),
                    'outstanding_balance': 0 if renewal.paid_at else renewal.amount,
                    'is_overdue': overdue, 'rent_status': 'paid' if renewal.paid_at else 'overdue' if overdue else 'due',
                })

        report.sort(key=lambda row: ('overdue', 'due', 'paid', 'expired').index(row['rent_status']))
        return Response({
            'count': len(report),
            'overdue_count': sum(row['is_overdue'] for row in report),
            'total_outstanding': sum(row['outstanding_balance'] for row in report),
            'currency': 'ZMW',
            'tenants': report,
        }, headers={'Cache-Control': 'private, no-store'})
