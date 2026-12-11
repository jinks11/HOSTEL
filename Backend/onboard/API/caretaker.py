from collections import defaultdict
from datetime import timedelta

from django.db import transaction
from django.db.models import Count, F, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apply.models import Application, Notification, STATUS_PAID, STATUS_PENDING, STATUS_OFFERED
from onboard.models import ApplicationRecommendation, CaretakerInvitation, HostelBlock, Room
from reports.models import DamageReport

from .room_management import RoomManagementView
from .serializers import ApplicationRecommendationSerializer


class CaretakerDashboardView(RoomManagementView):
    def get(self, request):
        blocks = HostelBlock.with_bedspace_counts(self.managed_blocks())
        room_counts = dict(self.managed_blocks().annotate(room_total=Count('rooms')).values_list('pk', 'room_total'))
        properties = [{
            'id': block.pk,
            'name': block.name,
            'location': block.location,
            'total_beds': block.total_bedspaces,
            'paid': block.paid_count,
            'rooms': room_counts.get(block.pk, 0),
        } for block in blocks.order_by('name', 'pk')]
        managed = self.managed_blocks()
        return Response({
            'hostels': properties,
            'tenants': sum(block['paid'] for block in properties),
            'rooms': sum(block['rooms'] for block in properties),
            'pending_applications': Application.objects.filter(block__in=managed, status=STATUS_PENDING).count(),
            'active_maintenance': DamageReport.objects.filter(hostel__in=managed, is_deleted=False)
                .exclude(status=DamageReport.Status.RESOLVED).count(),
        })


class CaretakerOccupancyView(RoomManagementView):
    def get(self, request):
        managed = self.managed_blocks()
        rooms_by_hostel = defaultdict(list)
        rooms = Room.objects.filter(block__in=managed).values('id', 'block_id', 'label').annotate(
            configured_beds=Count('beds'),
            occupied_beds=Count(
                'beds',
                filter=Q(beds__assignment__status=STATUS_PAID, beds__assignment__block_id=F('block_id')),
            ),
        ).order_by('label', 'pk')
        for room in rooms:
            rooms_by_hostel[room['block_id']].append({
                'id': room['id'],
                'label': room['label'],
                'configured_beds': room['configured_beds'],
                'occupied_beds': room['occupied_beds'],
                'vacant_beds': room['configured_beds'] - room['occupied_beds'],
            })

        hostels = [{
            'id': block.pk,
            'name': block.name,
            'location': block.location,
            'available_bedspaces': block.open_bedspaces,
            'held_bedspaces': block.offer_count + block.signed_count,
            'paid_bookings': block.paid_count,
            'rooms': rooms_by_hostel[block.pk],
        } for block in HostelBlock.with_bedspace_counts(managed).order_by('name', 'pk')]

        return Response(hostels, headers={'Cache-Control': 'private, no-store'})


class FaultInput(serializers.Serializer):
    location = serializers.CharField(max_length=255)
    description = serializers.CharField(max_length=4000)
    priority = serializers.ChoiceField(choices=DamageReport.Priority.choices, default=DamageReport.Priority.LOW)


class CaretakerMaintenanceView(RoomManagementView):
    def get(self, request, pk):
        block = get_object_or_404(self.managed_blocks(), pk=pk)
        reports = list(DamageReport.objects.filter(hostel=block, is_deleted=False)
                       .values('id', 'location', 'description', 'priority', 'status', 'landlord_note'))
        return Response(reports)


    @transaction.atomic
    def post(self, request, pk):
        from apply.services.notification import send_notification

        block = self.lock_block(pk)
        serializer = FaultInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        report = DamageReport.objects.create(
            hostel=block, tenantID=request.user, landlordID=block.landlord, **serializer.validated_data,
        )
        if block.landlord_id != request.user.pk:
            send_notification(
                recipient=block.landlord,
                notification_type='damage_report_created',
                title='Caretaker reported a fault',
                message=f'A fault was reported at {block.name}, {report.location}.',
                related_hostel=block,
            )
        return Response({'id': report.pk}, status=status.HTTP_201_CREATED)


class MaintenanceUpdate(serializers.Serializer):
    status = serializers.ChoiceField(choices=[DamageReport.Status.IN_PROGRESS, DamageReport.Status.RESOLVED])
    note = serializers.CharField(max_length=2000, allow_blank=True, required=False)


class CaretakerMaintenanceDetailView(RoomManagementView):
    @transaction.atomic
    def patch(self, request, pk, report_id):
        block = self.lock_block(pk)
        report = get_object_or_404(DamageReport.objects.select_for_update(), hostel=block, pk=report_id, is_deleted=False)
        serializer = MaintenanceUpdate(data=request.data)
        serializer.is_valid(raise_exception=True)
        changes = serializer.validated_data
        target = changes['status']
        expected = {
            DamageReport.Status.IN_PROGRESS: DamageReport.Status.PENDING,
            DamageReport.Status.RESOLVED: DamageReport.Status.IN_PROGRESS,
        }[target]
        if report.status == target:
            return Response(status=status.HTTP_204_NO_CONTENT)
        if report.status != expected:
            raise serializers.ValidationError({'detail': 'This report status has changed. Refresh and try again.'})
        if 'note' in changes:
            report.landlord_note = changes['note']
            report.save(update_fields=['landlord_note'])
        if target == DamageReport.Status.IN_PROGRESS:
            report.start_fix()
        else:
            report.resolve()
        from apply.services.notification import send_notification
        send_notification(
            recipient=report.tenantID,
            notification_type='damage_report_updated',
            title='Maintenance report updated',
            message=f'The status of your report at {block.name} is now {report.get_status_display()}.',
            related_hostel=block,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class AnnouncementInput(serializers.Serializer):
    title = serializers.CharField(max_length=120)
    message = serializers.CharField(max_length=1500)


class CaretakerAnnouncementsView(RoomManagementView):
    def get(self, request, pk):
        block = get_object_or_404(self.managed_blocks(), pk=pk)
        return Response(list(block.announcements.order_by('-created_at', '-pk').values('id', 'title', 'message', 'created_at')))

    @transaction.atomic
    def post(self, request, pk):
        block = self.lock_block(pk)
        serializer = AnnouncementInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry = block.announcements.create(author=request.user, **serializer.validated_data)
        recipients = Application.objects.filter(block=block, status=STATUS_PAID, applicant__in_app_notifications=True) \
            .values_list('applicant_id', flat=True).order_by().distinct()
        Notification.objects.bulk_create(
            Notification(
                recipient_id=user_id, notification_type='announcement', title=entry.title,
                message=entry.message, related_hostel=block,
            ) for user_id in recipients
        )
        return Response({'id': entry.pk}, status=status.HTTP_201_CREATED)


# ---- Caretaker invitation flow (landlord invites a new caretaker) ----

class CaretakerInvitationCreateView(APIView):
    """Landlord creates a caretaker invitation for a block they manage."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        block = get_object_or_404(HostelBlock.objects.select_for_update(), pk=pk, landlord=request.user)
        serializer = CaretakerInvitationSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        invitation = serializer.save()
        return Response(
            CaretakerInvitationListSerializer(invitation).data,
            status=status.HTTP_201_CREATED,
        )


class CaretakerInvitationListView(APIView):
    """Landlord lists caretaker invitations for a block they manage."""
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        block = get_object_or_404(HostelBlock.objects.filter(landlord=request.user), pk=pk)
        invitations = CaretakerInvitation.objects.filter(hostel_block=block).order_by('-created_at')
        return Response(CaretakerInvitationListSerializer(invitations, many=True).data)


class CaretakerInvitationCancelView(APIView):
    """Landlord cancels a pending caretaker invitation."""
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk, invitation_id):
        block = get_object_or_404(HostelBlock.objects.filter(landlord=request.user), pk=pk)
        invitation = get_object_or_404(
            CaretakerInvitation, pk=invitation_id, hostel_block=block, status='pending',
        )
        invitation.status = 'cancelled'
        invitation.save(update_fields=['status'])
        return Response(status=status.HTTP_204_NO_CONTENT)


class CaretakerInvitationAcceptView(APIView):
    """Invitee accepts a caretaker invitation using the token."""
    permission_classes = [IsAuthenticated]

    def post(self, request, token):
        serializer = CaretakerInvitationAcceptSerializer(
            data={'token': token}, context={'request': request},
        )
        serializer.is_valid(raise_exception=True)
        invitation = serializer.validated_data['token']

        user = request.user
        if user.email.lower().strip() != invitation.email.lower().strip():
            return Response(
                {'detail': 'This invitation was sent to a different email address.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        invitation.status = 'accepted'
        invitation.accepted_at = timezone.now()
        invitation.save(update_fields=['status', 'accepted_at'])

        block = invitation.hostel_block
        block.caretaker = user
        block.save(update_fields=['caretaker'])

        return Response({
            'detail': 'Invitation accepted. You are now the caretaker of this hostel.',
            'hostel_block_id': block.pk,
        })


# ---- Caretaker application review ----

class CaretakerApplicationListView(APIView):
    """Caretaker lists applications for blocks they manage (as landlord or caretaker)."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        blocks = HostelBlock.objects.filter(Q(landlord=user) | Q(caretaker=user))
        applications = Application.objects.filter(
            block__in=blocks,
        ).select_related('applicant', 'block').prefetch_related('caretaker_recommendations').order_by('-created_at', '-pk')

        block_id = request.query_params.get('block_id')
        if block_id is not None:
            block_id = serializers.IntegerField(min_value=1).run_validation(block_id)
            applications = applications.filter(block_id=block_id)

        status_param = request.query_params.get('status')
        if status_param:
            statuses = [s.strip().upper() for s in status_param.split(',') if s.strip()]
            if statuses:
                applications = applications.filter(status__in=statuses)

        data = []
        for app in applications:
            recommendations = app.caretaker_recommendations.all()
            data.append({
                'id': app.pk,
                'applicant_id': app.applicant_id,
                'applicant_name': app.applicant.name,
                'applicant_email': app.applicant.email,
                'university': app.applicant.university,
                'study_program': app.applicant.study_program,
                'block_id': app.block_id,
                'block_name': app.block.name,
                'status': app.status,
                'status_display': app.get_status_display(),
                'created_at': app.created_at,
                'recommendations': [
                    {
                        'caretaker_id': r.caretaker_id,
                        'is_yours': r.caretaker_id == user.pk,
                        'recommendation': r.recommendation,
                        'reason': r.reason,
                        'created_at': r.created_at,
                    }
                    for r in recommendations
                ],
            })
        return Response(data)


class CaretakerApplicationRecommendView(APIView):
    """Caretaker recommends approve or reject for an application on a block they manage."""
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, application_id):
        user = request.user
        managed_blocks = HostelBlock.objects.filter(Q(landlord=user) | Q(caretaker=user))
        application = get_object_or_404(
            Application.objects.select_for_update().filter(block__in=managed_blocks), pk=application_id,
        )
        block = application.block
        if application.status != STATUS_PENDING:
            return Response({'detail': 'Only pending applications can be recommended.'},
                            status=status.HTTP_409_CONFLICT)

        serializer = ApplicationRecommendationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        recommendation = serializer.validated_data['recommendation']
        reason = serializer.validated_data.get('reason', '')

        rec, created = ApplicationRecommendation.objects.get_or_create(
            application=application,
            caretaker=user,
            defaults={'recommendation': recommendation, 'reason': reason},
        )
        changed = rec.recommendation != recommendation or rec.reason != reason
        if changed:
            rec.recommendation = recommendation
            rec.reason = reason
            rec.save(update_fields=['recommendation', 'reason'])

        if (created or changed) and block.landlord_id != user.pk:
            from apply.services.notification import send_notification
            send_notification(
                recipient=block.landlord,
                notification_type='announcement',
                title=f'Caretaker recommendation: {application.block.name}',
                message=(
                    f'Caretaker {user.name or user.email} recommends {recommendation} '
                    f'for the application of {application.applicant.name or application.applicant.email}.'
                    + (f' Reason: {reason}' if reason else '')
                ),
                related_application=application,
                related_hostel=block,
            )

        return Response(
            ApplicationRecommendationSerializer(rec).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )
