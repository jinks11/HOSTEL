"""
DRF serializers for creating, listing, and annotating DamageReport records.
"""

import os
import uuid
from django.core.files.storage import default_storage
from django.conf import settings
from rest_framework import serializers
from reports.models import DamageReport
from onboard.models import HostelBlock, User
from apply.models import Application, STATUS_PAID


class DamageReportCreateSerializer(serializers.ModelSerializer):
    """Validate and persist a tenant damage report along with optional uploaded images."""
    landlord_id = serializers.PrimaryKeyRelatedField(
        source="landlordID", queryset=User.objects.all(), write_only=True
    )
    hostel_id = serializers.PrimaryKeyRelatedField(
        source="hostel", queryset=HostelBlock.objects.all(), write_only=True, required=False,
    )
    uploaded_images = serializers.ListField(
        max_length=10,
        child=serializers.ImageField(), 
        write_only=True, 
        required=False, 
        allow_empty=True
    )

    class Meta:
        model = DamageReport
        fields = [
            "id", "landlord_id", "hostel_id", "description", "location", "priority", "uploaded_images",
            "images", "status", "created_at"
        ]
        read_only_fields = ["id", "images", "status", "created_at"]

    def validate_landlord_id(self, value):
        if not value.groups.filter(name='Landlord').exists() and not value.is_superuser and value.role != 'SuperAdmin':
                raise serializers.ValidationError("The selected user is not a landlord.")
        return value
        
    def validate(self, attrs):
        tenant = self.context["request"].user
        landlord = attrs['landlordID']
        bookings = Application.objects.filter(applicant=tenant, status=STATUS_PAID, block__landlord=landlord)
        if not bookings.exists():
            raise serializers.ValidationError({'landlord_id': 'Choose a landlord with whom you have a paid booking.'})
        hostel = attrs.get('hostel')
        if hostel and not bookings.filter(block=hostel).exists():
            raise serializers.ValidationError({'hostel_id': 'Choose a hostel where you have a paid booking with this landlord.'})
        if not hostel:
            block_ids = list(bookings.order_by().values_list('block_id', flat=True).distinct()[:2])
            if len(block_ids) != 1:
                raise serializers.ValidationError({'hostel_id': 'Choose the hostel this report concerns.'})
            attrs['hostel'] = HostelBlock.objects.get(pk=block_ids[0])
        return attrs

    def create(self, validated_data):
        request = self.context["request"]
        uploaded_images = validated_data.pop("uploaded_images", [])

        image_urls = []
        for image in uploaded_images:
            ext = os.path.splitext(image.name)[1] or ".jpg"
            filename = f"reports/damage/{uuid.uuid4().hex}{ext}"
            saved_path = default_storage.save(filename, image)
            image_urls.append(f"{settings.MEDIA_URL}{saved_path}")

        report = DamageReport.objects.create(
            tenantID=request.user,
            images=image_urls,
            **validated_data
        )
        return report
        
class DamageReportListSerializer(serializers.ModelSerializer):
    """Read serializer exposing tenant metadata and human-readable priority/status labels."""
    tenant_name = serializers.CharField(source="tenantID.name", read_only=True)
    tenant_email = serializers.EmailField(source="tenantID.email", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    priority_display = serializers.CharField(source="get_priority_display", read_only=True)

    class Meta:
        model = DamageReport
        fields = [
            "id", "tenantID", "tenant_name", "tenant_email", "landlordID", "description",
            "location", "priority", "priority_display", "status", "status_display",
            "landlord_note", "images", "created_at", "in_progress_at", "resolved_at"
        ]

class LandlordNoteSerializer(serializers.ModelSerializer):
    """Partial-update serializer used by landlords to add status/resolution notes."""
    class Meta:
        model = DamageReport
        fields = ["landlord_note"]