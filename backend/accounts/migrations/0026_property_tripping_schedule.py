from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [('accounts', '0025_lot_property_details_and_images')]

    operations = [
        migrations.CreateModel(
            name='PropertyTrippingSchedule',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('proposed_date', models.DateField()), ('proposed_time', models.TimeField()),
                ('meeting_location', models.CharField(max_length=255)), ('instructions', models.TextField(blank=True, default='')),
                ('preferred_date', models.DateField(blank=True, null=True)), ('preferred_time', models.TimeField(blank=True, null=True)),
                ('reschedule_reason', models.TextField(blank=True, default='')),
                ('status', models.CharField(choices=[('pending_confirmation', 'Pending Confirmation'), ('confirmed', 'Confirmed'), ('reschedule_requested', 'Reschedule Requested'), ('completed', 'Completed'), ('cancelled', 'Cancelled')], default='pending_confirmation', max_length=30)),
                ('confirmed_at', models.DateTimeField(blank=True, null=True)), ('completed_at', models.DateTimeField(blank=True, null=True)),
                ('cancelled_at', models.DateTimeField(blank=True, null=True)), ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('proposed_by', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='proposed_trippings', to=settings.AUTH_USER_MODEL)),
                ('reservation', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='tripping_schedule', to='accounts.reservationrequest')),
            ], options={'ordering': ['proposed_date', 'proposed_time', 'id']},
        ),
        migrations.CreateModel(
            name='PropertyTrippingHistory',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('action', models.CharField(max_length=40)),
                ('status', models.CharField(choices=[('pending_confirmation', 'Pending Confirmation'), ('confirmed', 'Confirmed'), ('reschedule_requested', 'Reschedule Requested'), ('completed', 'Completed'), ('cancelled', 'Cancelled')], max_length=30)),
                ('proposed_date', models.DateField()), ('proposed_time', models.TimeField()),
                ('meeting_location', models.CharField(max_length=255)), ('instructions', models.TextField(blank=True, default='')),
                ('preferred_date', models.DateField(blank=True, null=True)), ('preferred_time', models.TimeField(blank=True, null=True)),
                ('reschedule_reason', models.TextField(blank=True, default='')), ('created_at', models.DateTimeField(auto_now_add=True)),
                ('changed_by', models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='tripping_changes', to=settings.AUTH_USER_MODEL)),
                ('schedule', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='history', to='accounts.propertytrippingschedule')),
            ], options={'ordering': ['created_at', 'id']},
        ),
    ]
