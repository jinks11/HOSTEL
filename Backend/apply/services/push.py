import logging

import requests
from django.conf import settings
from django.db import transaction
from django.db.models import Exists, OuterRef

from apply.models import Notification, PushDevice

logger = logging.getLogger(__name__)


def deliver_push_updates():
    if not settings.EXPO_PUSH_ENABLED:
        return
    unread = Notification.objects.filter(recipient_id=OuterRef('user_id'), pk__gt=OuterRef('last_notification_id'), is_read=False)
    ids = list(PushDevice.objects.filter(user__in_app_notifications=True).filter(Exists(unread)).values_list('pk', flat=True))
    for device_id in ids:
        deliver_to_device(device_id)


@transaction.atomic
def deliver_to_device(device_id):
    device = PushDevice.objects.select_for_update(skip_locked=True).filter(pk=device_id, user__in_app_notifications=True).first()
    if not device:
        return
    newest = Notification.objects.filter(recipient_id=device.user_id, is_read=False, pk__gt=device.last_notification_id).order_by('-pk').first()
    if not newest:
        return
    headers = {'Accept': 'application/json'}
    if settings.EXPO_PUSH_ACCESS_TOKEN:
        headers['Authorization'] = f'Bearer {settings.EXPO_PUSH_ACCESS_TOKEN}'
    try:
        response = requests.post('https://exp.host/--/api/v2/push/send', headers=headers, timeout=4,
                                 json={'to': device.token, 'title': 'Hostel update', 'channelId': 'hostel-updates',
                                       'body': 'Open your inbox to read your new notifications.', 'sound': 'default'})
        response.raise_for_status()
        ticket = response.json()['data']
        if ticket.get('status') == 'ok':
            device.last_notification_id = newest.pk
            device.save(update_fields=['last_notification_id'])
        elif ticket.get('details', {}).get('error') == 'DeviceNotRegistered':
            device.delete()
        else:
            logger.warning('Push provider did not accept the update for device %s', device_id)
    except (requests.RequestException, ValueError, KeyError, AttributeError):
        logger.warning('Push delivery unavailable for device %s', device_id)
