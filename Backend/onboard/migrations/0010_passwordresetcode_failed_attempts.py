from django.db import migrations, models


def expire_existing_codes(apps, schema_editor):
    reset_codes = apps.get_model('onboard', 'PasswordResetCode')
    reset_codes.objects.using(schema_editor.connection.alias).all().update(used=True, code="")


class Migration(migrations.Migration):
    dependencies = [('onboard', '0009_applicationrecommendation_caretakerinvitation')]

    operations = [
        migrations.AddField(
            model_name='passwordresetcode',
            name='failed_attempts',
            field=models.PositiveSmallIntegerField(default=0),
        ),
        migrations.AlterField(
            model_name='passwordresetcode',
            name='code',
            field=models.CharField(max_length=64),
        ),
        migrations.RunPython(expire_existing_codes, expire_existing_codes),
    ]
