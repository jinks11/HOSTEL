"""
Domain model for tenant-submitted damage and maintenance reports.
"""

from django.db import models
from django.conf import settings
from django.utils import timezone

User = settings.AUTH_USER_MODEL

class DamageReport(models.Model):
    """
    Maintenance issue submitted by a tenant against a landlord's property.
    Supports status transitions (pending -> in_progress -> resolved) and soft deletion.
    """
    class Priority(models.TextChoices):
        LOW = 'low', 'Low'
        MEDIUM = 'medium', 'Medium'
        HIGH = 'high', 'High'
    
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        IN_PROGRESS = "in_progress", "In Progress"
        RESOLVED = "resolved", "Resolved"

    tenantID = models.ForeignKey(User, on_delete=models.CASCADE, related_name="submitted_damage_reports")
    landlordID = models.ForeignKey(User, on_delete=models.CASCADE, related_name="received_damage_reports")
    hostel = models.ForeignKey(
        'onboard.HostelBlock', null=True, blank=True, on_delete=models.SET_NULL, related_name='damage_reports',
    )
    description = models.TextField()
    location = models.CharField(max_length=255)
    priority = models.CharField(max_length=10, choices=Priority.choices, default=Priority.LOW)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)

    landlord_note = models.TextField(blank=True, null=True)
    images = models.JSONField(default=list, blank=True)  # Store image URLs or paths as a list

    created_at = models.DateTimeField(auto_now_add=True)
    in_progress_at = models.DateTimeField(blank=True, null=True)
    resolved_at = models.DateTimeField(blank=True, null=True)
    updated_at = models.DateTimeField(auto_now=True)

    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(blank=True, null=True)
    deleted_by = models.ForeignKey(User, on_delete=models.SET_NULL, blank=True, null=True, related_name="deleted_damage_reports")

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=["landlordID", "status", "is_deleted"]),
            models.Index(fields=["tenantID", "is_deleted"]),
        ]
    
    def start_fix(self):
        """Transition report from pending to in-progress and record the start timestamp."""
        self.status = self.Status.IN_PROGRESS
        self.in_progress_at = timezone.now()
        self.save(update_fields=['status', 'in_progress_at', 'updated_at'])

    def resolve(self):
        """Mark the damage report as resolved and record the resolution timestamp."""
        self.status = self.Status.RESOLVED
        self.resolved_at = timezone.now()
        self.save(update_fields=['status', 'resolved_at', 'updated_at'])

    def soft_delete(self, by_user):
        """Soft-delete a report while preserving audit fields (deleted_at, deleted_by)."""
        self.is_deleted = True
        self.deleted_at = timezone.now()
        self.deleted_by = by_user
        self.save(update_fields=['is_deleted', 'deleted_at', 'deleted_by', 'updated_at'])

    def __str__(self):
        return f"DamageReport #{self.id} - {self.get_status_display()}"

