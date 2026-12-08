from django.db import migrations, models
import django.db.models.deletion
from django.db.models import Count


def backfill_moved_reservations(apps, schema_editor):
    ReservationRequest = apps.get_model('accounts', 'ReservationRequest')
    SaleTransaction = apps.get_model('accounts', 'SaleTransaction')

    duplicates = list(
        SaleTransaction.objects.exclude(reservation_id=None)
        .values('reservation_id')
        .annotate(total=Count('id'))
        .filter(total__gt=1)
        .values_list('reservation_id', flat=True)
    )
    if duplicates:
        raise RuntimeError(
            'Cannot enforce one sale per reservation. Resolve duplicate sales for reservation IDs: '
            + ', '.join(str(value) for value in duplicates)
        )

    for sale in SaleTransaction.objects.exclude(reservation_id=None).order_by('created_at', 'id'):
        ReservationRequest.objects.filter(
            pk=sale.reservation_id,
            moved_to_sales_at__isnull=True,
        ).update(
            moved_to_sales_at=sale.created_at,
            moved_to_sales_by_id=sale.created_by_id,
        )


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0028_pending_tripping_agent_assignment'),
    ]

    operations = [
        migrations.AddField(
            model_name='reservationrequest',
            name='moved_to_sales_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='reservationrequest',
            name='moved_to_sales_by',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='sales_eligible_reservations',
                to='accounts.user',
            ),
        ),
        migrations.RunPython(backfill_moved_reservations, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name='saletransaction',
            constraint=models.UniqueConstraint(
                condition=models.Q(('reservation__isnull', False)),
                fields=('reservation',),
                name='unique_sale_per_reservation',
            ),
        ),
    ]
