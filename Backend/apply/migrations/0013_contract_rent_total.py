from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('apply', '0012_alter_application_status_contractrenewal'),
    ]

    operations = [
        migrations.AddField(
            model_name='contract',
            name='rent_total',
            field=models.DecimalField(blank=True, decimal_places=2, max_digits=12, null=True),
        ),
    ]
