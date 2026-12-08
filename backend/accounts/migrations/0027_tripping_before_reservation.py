from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def backfill_tripping_parties(apps, schema_editor):
    Tripping = apps.get_model('accounts', 'PropertyTrippingSchedule')
    for row in Tripping.objects.select_related('reservation').all():
        row.lot_id = row.reservation.lot_id
        row.client_id = row.reservation.client_id
        row.assigned_agent_id = row.reservation.assigned_agent_id or row.proposed_by_id
        row.save(update_fields=['lot', 'client', 'assigned_agent'])


class Migration(migrations.Migration):
    dependencies = [('accounts', '0026_property_tripping_schedule')]
    operations = [
        migrations.AddField('propertytrippingschedule', 'lot', models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT, related_name='tripping_requests', to='accounts.lot')),
        migrations.AddField('propertytrippingschedule', 'client', models.ForeignKey(null=True, on_delete=django.db.models.deletion.CASCADE, related_name='tripping_requests', to=settings.AUTH_USER_MODEL)),
        migrations.AddField('propertytrippingschedule', 'assigned_agent', models.ForeignKey(limit_choices_to={'role': 'agent'}, null=True, on_delete=django.db.models.deletion.PROTECT, related_name='assigned_tripping_requests', to=settings.AUTH_USER_MODEL)),
        migrations.RunPython(backfill_tripping_parties, migrations.RunPython.noop),
        migrations.AlterField('propertytrippingschedule', 'lot', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='tripping_requests', to='accounts.lot')),
        migrations.AlterField('propertytrippingschedule', 'client', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='tripping_requests', to=settings.AUTH_USER_MODEL)),
        migrations.AlterField('propertytrippingschedule', 'assigned_agent', models.ForeignKey(limit_choices_to={'role': 'agent'}, on_delete=django.db.models.deletion.PROTECT, related_name='assigned_tripping_requests', to=settings.AUTH_USER_MODEL)),
        migrations.AlterField('propertytrippingschedule', 'reservation', models.OneToOneField(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='tripping_schedule', to='accounts.reservationrequest')),
        migrations.AlterField('propertytrippingschedule', 'proposed_date', models.DateField(blank=True, null=True)),
        migrations.AlterField('propertytrippingschedule', 'proposed_time', models.TimeField(blank=True, null=True)),
        migrations.AlterField('propertytrippingschedule', 'meeting_location', models.CharField(blank=True, default='', max_length=255)),
        migrations.AlterField('propertytrippingschedule', 'proposed_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name='proposed_trippings', to=settings.AUTH_USER_MODEL)),
        migrations.AlterField('propertytrippingschedule', 'status', models.CharField(choices=[('requested', 'Requested'), ('pending_confirmation', 'Pending Confirmation'), ('confirmed', 'Confirmed'), ('declined', 'Declined'), ('reschedule_requested', 'Reschedule Requested'), ('completed', 'Completed'), ('cancelled', 'Cancelled')], default='requested', max_length=30)),
        migrations.AlterField('propertytrippinghistory', 'status', models.CharField(choices=[('requested', 'Requested'), ('pending_confirmation', 'Pending Confirmation'), ('confirmed', 'Confirmed'), ('declined', 'Declined'), ('reschedule_requested', 'Reschedule Requested'), ('completed', 'Completed'), ('cancelled', 'Cancelled')], max_length=30)),
        migrations.AddConstraint('propertytrippingschedule', models.UniqueConstraint(condition=models.Q(status__in=['requested', 'pending_confirmation', 'confirmed', 'declined']), fields=('client', 'lot'), name='unique_active_client_lot_tripping')),
        migrations.AlterModelOptions('propertytrippingschedule', options={'ordering': ['-created_at', 'id']}),
        migrations.AddField('notification', 'property_tripping', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='notifications', to='accounts.propertytrippingschedule')),
    ]
