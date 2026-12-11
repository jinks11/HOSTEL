from rest_framework import generics, serializers
from rest_framework.permissions import IsAuthenticated

from django.conf import settings
from django.db import transaction
from django.db.models import Max
from rest_framework.response import Response
from rest_framework.views import APIView
from apply.models import Notification, PushDevice
from onboard.models import User


class NotificationPreferencesSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ('in_app_notifications', 'email_notifications')

    def update(self, instance, validated_data):
        for field, value in validated_data.items():
            setattr(instance, field, value)
        if validated_data:
            instance.save(update_fields=validated_data.keys())
        return instance


class NotificationPreferencesView(generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = NotificationPreferencesSerializer

    def get_object(self):
        return self.request.user


class PushDeviceInput(serializers.Serializer):
    token = serializers.RegexField(r'^(?:ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$', max_length=160)


class PushDeviceView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        if not settings.EXPO_PUSH_ENABLED:
            return Response({'detail': 'Device push is not configured on this server.'}, status=503)
        data = PushDeviceInput(data=request.data)
        data.is_valid(raise_exception=True)
        latest = Notification.objects.filter(recipient=request.user).aggregate(latest=Max('id'))['latest'] or 0
        device, created = PushDevice.objects.select_for_update().get_or_create(
            token=data.validated_data['token'], defaults={'user': request.user, 'last_notification_id': latest})
        if not created and device.user_id != request.user.pk:
            device.user = request.user
            device.last_notification_id = latest
            device.save(update_fields=['user', 'last_notification_id'])
        return Response(status=204)

    def delete(self, request):
        data = PushDeviceInput(data=request.data)
        data.is_valid(raise_exception=True)
        PushDevice.objects.filter(user=request.user, token=data.validated_data['token']).delete()
        return Response(status=204)
