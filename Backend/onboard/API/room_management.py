from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apply.API.serializers import ContractRenewalSerializer
from apply.models import Application, Contract, ContractRenewal, STATUS_MOVED_OUT, STATUS_PAID
from apply.services.notification import send_notification
from onboard.models import Bedspace, HostelBlock, Room

from .serializers import CaretakerEmailField


class RoomInput(serializers.Serializer):
    label = serializers.CharField(max_length=60)
    bed_count = serializers.IntegerField(min_value=1)


class BedInput(serializers.Serializer):
    label = serializers.CharField(max_length=60)


class AssignmentInput(serializers.Serializer):
    bedspace_id = serializers.IntegerField(min_value=1, allow_null=True)


class RenewalInput(serializers.Serializer):
    start_date = serializers.DateField()
    end_date = serializers.DateField()
    terms = serializers.CharField(max_length=10000)


class CaretakerInput(serializers.Serializer):
    email = CaretakerEmailField(allow_null=True)


class RoomManagementView(APIView):
    permission_classes = [IsAuthenticated]

    def managed_blocks(self):
        user = self.request.user
        return HostelBlock.objects.filter(Q(landlord=user) | Q(caretaker=user))

    def lock_block(self, pk):
        return get_object_or_404(self.managed_blocks().select_for_update(), pk=pk)


class ManagedHostelList(RoomManagementView):
    def get(self, request):
        return Response(list(self.managed_blocks().order_by('name', 'pk').values('id', 'name')))


class ManagedHostelDetail(RoomManagementView):
    def get(self, request, pk):
        blocks = HostelBlock.with_bedspace_counts(self.managed_blocks().select_related('caretaker'))
        block = get_object_or_404(blocks, pk=pk)
        rooms = list(block.rooms.prefetch_related('beds'))
        tenants = list(Application.objects.filter(block=block, status=STATUS_PAID)
                       .select_related('applicant', 'contract').prefetch_related('contract__renewals')
                       .order_by('applicant__name', 'pk'))
        tenancies = []
        for tenant in tenants:
            contract = getattr(tenant, 'contract', None)
            renewals = list(contract.renewals.all()) if contract else []
            agreed = [r for r in renewals if r.status in ('recorded', 'signed')]
            awaiting_signature = any(r.status == 'offered' for r in renewals)
            tenancies.append({
                'id': tenant.pk,
                'name': tenant.applicant.name,
                'bedspace_id': tenant.bedspace_id,
                'contract_end_date': agreed[-1].end_date if agreed else contract.end_date if contract else None,
                'can_renew': bool(block.landlord_id == request.user.pk and contract and contract.immutable
                                  and contract.payment_made and contract.end_date and not awaiting_signature),
                'renewals': ContractRenewalSerializer(renewals, many=True).data if block.landlord_id == request.user.pk else [],
            })
        assigned = {tenant.bedspace_id: tenant.pk for tenant in tenants if tenant.bedspace_id}
        owner = block.landlord_id == request.user.pk
        return Response({
            'id': block.pk,
            'name': block.name,
            'room_limit': block.room_count,
            'bed_limit': block.total_bedspaces,
            'available_bedspaces': block.open_bedspaces,
            'occupied_bedspaces': block.paid_count,
            'outstanding_offers': block.offer_count,
            'signed_awaiting_payment': block.signed_count,
            'can_manage_capacity': owner,
            'can_manage_caretaker': owner,
            'caretaker_email': block.caretaker.email if owner and block.caretaker_id else None,
            'rooms': [{
                'id': room.pk,
                'label': room.label,
                'beds': [{
                    'id': bed.pk,
                    'label': bed.label,
                    'application_id': assigned.get(bed.pk),
                } for bed in room.beds.all()],
            } for room in rooms],
            'tenants': tenancies,
        }, headers={'Cache-Control': 'private, no-store'})

    @transaction.atomic
    def patch(self, request, pk):
        block = get_object_or_404(HostelBlock.objects.select_for_update(), pk=pk, landlord=request.user)
        serializer = CaretakerInput(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        block.caretaker = serializer.validated_data['email']
        block.save(update_fields=['caretaker'])
        return Response(status=status.HTTP_204_NO_CONTENT)


class ManagedRoomList(RoomManagementView):
    @transaction.atomic
    def post(self, request, pk):
        block = self.lock_block(pk)
        serializer = RoomInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        label = serializer.validated_data['label']
        bed_count = serializer.validated_data['bed_count']
        if block.rooms.count() >= block.room_count:
            raise serializers.ValidationError({'detail': 'The hostel has reached its configured room limit.'})
        if block.rooms.filter(label__iexact=label).exists():
            raise serializers.ValidationError({'label': 'A room with this label already exists.'})
        if Bedspace.objects.filter(room__block=block).count() + bed_count > block.total_bedspaces:
            raise serializers.ValidationError({'bed_count': 'This exceeds the hostel bedspace capacity.'})
        room = Room.objects.create(block=block, label=label)
        Bedspace.objects.bulk_create(Bedspace(room=room, label=str(number)) for number in range(1, bed_count + 1))
        return Response({'id': room.pk}, status=status.HTTP_201_CREATED)


class ManagedRoomDetail(RoomManagementView):
    @transaction.atomic
    def delete(self, request, pk, room_id):
        block = self.lock_block(pk)
        room = get_object_or_404(block.rooms, pk=room_id)
        if room.beds.filter(assignment__status=STATUS_PAID).exists():
            raise serializers.ValidationError({'detail': 'Move or unassign the tenants before removing this room.'})
        room.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ManagedBedList(RoomManagementView):
    @transaction.atomic
    def post(self, request, pk, room_id):
        block = self.lock_block(pk)
        room = get_object_or_404(block.rooms, pk=room_id)
        serializer = BedInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        label = serializer.validated_data['label']
        if room.beds.filter(label__iexact=label).exists():
            raise serializers.ValidationError({'label': 'A bed with this label already exists in the room.'})
        if Bedspace.objects.filter(room__block=block).count() >= block.total_bedspaces:
            raise serializers.ValidationError({'detail': 'The hostel has reached its configured bedspace capacity.'})
        bed = room.beds.create(label=label)
        return Response({'id': bed.pk}, status=status.HTTP_201_CREATED)


class ManagedBedDetail(RoomManagementView):
    @transaction.atomic
    def delete(self, request, pk, bed_id):
        block = self.lock_block(pk)
        bed = get_object_or_404(Bedspace, pk=bed_id, room__block=block)
        if Application.objects.filter(bedspace=bed, status=STATUS_PAID).exists():
            raise serializers.ValidationError({'detail': 'Move or unassign the tenant before removing this bed.'})
        bed.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def notify_roommates(application, room, message):
    roommates = Application.objects.filter(
        block_id=application.block_id, bedspace__room=room, status=STATUS_PAID,
    ).exclude(applicant_id=application.applicant_id).select_related('applicant')
    for roommate in roommates:
        send_notification(
            recipient=roommate.applicant,
            notification_type='announcement',
            title=f'Roommate update: {room.label}',
            message=message,
            related_application=roommate,
            related_hostel=room.block,
        )


class ManagedBedAssignment(RoomManagementView):
    @transaction.atomic
    def put(self, request, pk, application_id):
        # Take the application lock before the block lock, as in application review.
        application = get_object_or_404(
            Application.objects.select_for_update(), pk=application_id, block_id=pk,
            block__in=self.managed_blocks(), status=STATUS_PAID,
        )
        old_bedspace = application.bedspace
        block = self.lock_block(pk)
        serializer = AssignmentInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        bed_id = serializer.validated_data['bedspace_id']
        bed = None
        if bed_id is not None:
            bed = get_object_or_404(Bedspace, pk=bed_id, room__block=block)
            other = Application.objects.filter(bedspace=bed).exclude(pk=application.pk)
            if other.exists():
                raise serializers.ValidationError({'bedspace_id': 'This bed is already assigned to another tenant.'})
        if application.bedspace_id == bed_id:
            return Response(status=status.HTTP_204_NO_CONTENT)

        application.bedspace = bed
        application.save(update_fields=['bedspace'])
        old_room = old_bedspace.room if old_bedspace else None
        new_room = bed.room if bed else None
        message = (
            f'Your bed assignment at {block.name} is now Room {new_room.label}, Bed {bed.label}.'
            if bed else f'Your bed assignment at {block.name} was removed.'
        )
        send_notification(
            recipient=application.applicant,
            notification_type='announcement',
            title=f'Room assignment updated: {block.name}',
            message=message,
            related_application=application,
            related_hostel=block,
        )
        if old_room != new_room:
            if old_room:
                notify_roommates(application, old_room, f'A roommate has left your room at {block.name}.')
            if new_room:
                notify_roommates(application, new_room, f'A roommate has been assigned to your room at {block.name}.')
        return Response(status=status.HTTP_204_NO_CONTENT)


class ManagedMoveOut(RoomManagementView):
    @transaction.atomic
    def post(self, request, pk, application_id):
        application = get_object_or_404(
            Application.objects.select_for_update(), pk=application_id, block_id=pk,
            block__in=self.managed_blocks(), status__in=[STATUS_PAID, STATUS_MOVED_OUT],
        )
        block = self.lock_block(pk)
        previous_bed = application.bedspace if application.status == STATUS_PAID else None
        application.leave_hostel(by_user=request.user)
        if previous_bed:
            notify_roommates(application, previous_bed.room, f'A roommate has moved out of your room at {block.name}.')
        return Response(status=status.HTTP_204_NO_CONTENT)


class ManagedContractRenewal(RoomManagementView):
    @transaction.atomic
    def post(self, request, pk, application_id):
        application = get_object_or_404(
            Application.objects.select_for_update(), pk=application_id, block_id=pk,
            block__landlord=request.user, status=STATUS_PAID,
        )
        contract = getattr(application, 'contract', None)
        if not contract or not contract.immutable or not contract.payment_made or not contract.end_date:
            raise serializers.ValidationError({'detail': 'A finalized, paid contract with an end date is required.'})

        serializer = RenewalInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        renewal = serializer.validated_data
        existing = contract.renewals.exclude(status='declined').filter(start_date=renewal['start_date']).first()
        if existing and existing.end_date == renewal['end_date'] and existing.terms == renewal['terms']:
            return Response(ContractRenewalSerializer(existing).data)

        if contract.renewals.filter(status='offered').exists():
            raise serializers.ValidationError({'detail': 'There is already a renewal awaiting the tenant’s signature.'})
        latest = contract.renewals.filter(status__in=['signed', 'recorded']).order_by('-start_date').first()
        expected_start = latest.end_date if latest else contract.end_date
        if renewal['start_date'] != expected_start:
            raise serializers.ValidationError({'start_date': f'The renewal must start on {expected_start}, when the current term ends.'})
        if renewal['end_date'] <= max(expected_start, timezone.localdate()):
            raise serializers.ValidationError({'end_date': 'Choose a future end date after the renewal starts.'})

        months = Contract.duration_from_dates(renewal['start_date'], renewal['end_date'])
        record = contract.renewals.create(recorded_by=request.user, status='offered',
                                         amount=application.block.bedspace_price * months, **renewal)
        send_notification(application.applicant, 'announcement', 'Review your renewal',
                          f'Open Applications to review the new term at {application.block.name}.',
                          related_application=application)
        return Response(ContractRenewalSerializer(record).data, status=status.HTTP_201_CREATED)


class RenewalDecisionInput(serializers.Serializer):
    decision = serializers.ChoiceField(choices=['sign', 'decline'])
    signed_name = serializers.CharField(max_length=150, required=False)


class TenantRenewalDecision(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, pk):
        data = RenewalDecisionInput(data=request.data)
        data.is_valid(raise_exception=True)
        renewal = get_object_or_404(ContractRenewal.objects.select_for_update(), pk=pk,
                                    contract__application__applicant=request.user,
                                    contract__application__status=STATUS_PAID)
        sign = data.validated_data['decision'] == 'sign'
        target = 'signed' if sign else 'declined'
        if renewal.status == target:
            return Response(ContractRenewalSerializer(renewal).data)
        if renewal.status != 'offered' or renewal.end_date <= timezone.localdate():
            raise serializers.ValidationError({'detail': 'This renewal is no longer available.'})
        if sign:
            name = data.validated_data.get('signed_name')
            if not name:
                raise serializers.ValidationError({'signed_name': 'Enter your full name to sign the renewal.'})
            renewal.signed_name = name
            renewal.signed_at = timezone.now()
        renewal.status = target
        renewal.save(update_fields=['status', 'signed_name', 'signed_at'])
        app = renewal.contract.application
        send_notification(app.block.landlord, 'announcement', f'Renewal {target}',
                          f'{request.user.name} {target} the renewal for {app.block.name}.',
                          related_application=app)
        return Response(ContractRenewalSerializer(renewal).data)
