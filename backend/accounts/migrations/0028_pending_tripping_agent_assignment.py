from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


STATUS_CHOICES = [
    ('pending_assignment', 'Pending Agent Assignment'),
    ('requested', 'Requested'),
    ('pending_confirmation', 'Pending Confirmation'),
    ('confirmed', 'Confirmed'),
    ('declined', 'Declined'),
    ('reschedule_requested', 'Reschedule Requested'),
    ('completed', 'Completed'),
    ('cancelled', 'Cancelled'),
]


class Migration(migrations.Migration):
    dependencies = [('accounts', '0027_tripping_before_reservation')]

    operations = [
        migrations.RemoveConstraint(
            model_name='propertytrippingschedule',
            name='unique_active_client_lot_tripping',
        ),
        migrations.AlterField(
            model_name='propertytrippingschedule',
            name='assigned_agent',
            field=models.ForeignKey(
                blank=True, null=True, limit_choices_to={'role': 'agent'},
                on_delete=django.db.models.deletion.PROTECT,
                related_name='assigned_tripping_requests', to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AlterField(
            model_name='propertytrippingschedule', name='status',
            field=models.CharField(choices=STATUS_CHOICES, default='requested', max_length=30),
        ),
        migrations.AlterField(
            model_name='propertytrippinghistory', name='status',
            field=models.CharField(choices=STATUS_CHOICES, max_length=30),
        ),
        migrations.AddConstraint(
            model_name='propertytrippingschedule',
            constraint=models.UniqueConstraint(
                condition=models.Q(status__in=['pending_assignment', 'requested', 'pending_confirmation', 'confirmed', 'declined']),
                fields=('client', 'lot'), name='unique_active_client_lot_tripping',
            ),
        ),
    ]
