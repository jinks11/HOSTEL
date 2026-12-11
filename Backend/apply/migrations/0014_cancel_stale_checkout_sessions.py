from django.db import migrations
from django.utils import timezone


def cancel_stale_checkout_sessions(apps, schema_editor):
    payment = apps.get_model('apply', 'Payment')
    payment.objects.using(schema_editor.connection.alias).filter(
        contract__application__status='CANCELLED', status__in=['pending', 'processing'],
    ).update(
        status='cancelled',
        status_message='The associated booking was cancelled.',
        updated_at=timezone.now(),
    )


class Migration(migrations.Migration):
    dependencies = [('apply', '0013_contract_rent_total')]

    operations = [migrations.RunPython(cancel_stale_checkout_sessions, migrations.RunPython.noop)]
