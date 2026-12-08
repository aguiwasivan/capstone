"""Generate explicitly marked demonstration sales on a local SQLite database."""
import calendar
import csv
import json
import random
from collections import Counter
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

from django.core.management.base import BaseCommand, CommandError
from django.db import connections, transaction
from django.db.models import Sum
from django.utils import timezone

from accounts.models import ReservationRequest, SaleTransaction, SystemParameter, User
from sales.serializers import SaleTransactionSerializer
from sales.views import apply_sale_conversion, matching_blueprint_lots_for_lot, validate_sale_conversion

MARKER = 'CITYFAVOR_DUMMY_SALE_V1:'
START = date(2024, 7, 1)


class Command(BaseCommand):
    help = 'Generate or remove marked demonstration sales in a separate SQLite database.'

    def add_arguments(self, parser):
        parser.add_argument('--database', default='default')
        parser.add_argument('--mapping', help='JSON file mapping assigned agent IDs to broker and manager IDs')
        parser.add_argument('--dry-run', action='store_true')
        parser.add_argument('--remove', action='store_true')
        parser.add_argument('--seed', type=int, default=42)
        parser.add_argument('--csv', dest='csv_path', help='Export generated sales to a new CSV file')

    def handle(self, *args, **opts):
        alias = opts['database']
        if alias != 'default' or connections[alias].vendor != 'sqlite':
            raise CommandError('Use a separate SQLite development database as the default database. PostgreSQL is never modified by this command.')
        if opts['remove']:
            return self.remove(opts['dry_run'])
        if not opts['mapping']:
            raise CommandError('--mapping is required; no agent/broker/manager hierarchy is stored in the user model.')
        try:
            with open(opts['mapping'], encoding='utf-8') as source:
                mapping = json.load(source)
            rates = {}
            for role in ('agent', 'broker', 'manager'):
                rates[role] = Decimal(SystemParameter.objects.get(key=role + '-commission-percent').value)
                if not rates[role].is_finite() or not 0 <= rates[role] <= 100:
                    raise ValueError('Invalid commission percentage')
        except (OSError, ValueError, TypeError, InvalidOperation, SystemParameter.DoesNotExist) as exc:
            raise CommandError('Supply a valid mapping and all three existing commission parameters: ' + str(exc)) from exc
        if not isinstance(mapping, dict):
            raise CommandError('Mapping must be an object keyed by agent ID.')
        staff = {}
        try:
            for agent_id, values in mapping.items():
                agent = User.objects.get(pk=int(agent_id), role='agent', is_active=True)
                broker = User.objects.get(pk=values['broker'], role='broker', is_active=True)
                manager = User.objects.get(pk=values['manager'], role='manager', is_active=True)
                staff[agent.pk] = (agent, broker, manager)
        except (User.DoesNotExist, KeyError, ValueError, TypeError) as exc:
            raise CommandError('Each mapping entry must identify an active agent, broker and manager: ' + str(exc)) from exc
        today = timezone.localdate()
        rng = random.Random(opts['seed'])
        reservations = list(ReservationRequest.objects.select_related('lot__subdivision', 'client', 'assigned_agent').filter(
            status='approved', lot__status='reserved', lot__price__gt=0, assigned_agent_id__in=staff,
            client__role='client', lot__subdivision__isnull=False, sales__isnull=True,
            lot__sales__isnull=True).distinct().order_by('pk'))
        rng.shuffle(reservations)
        months = []
        year, month = START.year, START.month
        while (year, month) <= (today.year, today.month):
            months.append(date(year, month, 1))
            year, month = (year + 1, 1) if month == 12 else (year, month + 1)
        # A seasonal baseline plus seeded month-specific noise creates peaks and
        # slow periods without imposing a monotonic trend.  Contract totals still
        # come exclusively from the selected lots; no chart values are invented.
        seasonal = (0.82, 0.94, 1.08, 0.91, 1.17, 0.88,
                    1.03, 1.22, 0.96, 1.13, 0.86, 1.19)
        month_weights = {
            month: seasonal[month.month - 1] * rng.uniform(0.72, 1.28)
            for month in months
        }
        # Spread eligible reservations across months, subject to their actual creation/review date.
        counts = Counter()
        used_lots = set()
        created = []
        with transaction.atomic():
            for reservation in reservations:
                if reservation.lot_id in used_lots:
                    continue
                earliest = max(START, timezone.localtime(reservation.created_at).date())
                if reservation.reviewed_at:
                    earliest = max(earliest, timezone.localtime(reservation.reviewed_at).date())
                eligible = [m for m in months if date(m.year, m.month, calendar.monthrange(m.year, m.month)[1]) >= earliest]
                if not eligible or earliest > today:
                    continue
                chosen = min(
                    eligible,
                    key=lambda m: (counts[m] + rng.uniform(0.15, 0.95)) / month_weights[m],
                )
                end = min(today, date(chosen.year, chosen.month, calendar.monthrange(chosen.year, chosen.month)[1]))
                start = max(earliest, chosen)
                if end < start:
                    continue
                sale_date = start + timedelta(days=rng.randrange((end - start).days + 1))
                agent, broker, manager = staff[reservation.assigned_agent_id]
                map_rows = list(matching_blueprint_lots_for_lot(reservation.lot).values('id', 'status'))
                if len(map_rows) > 1 or any(row['status'] != 'reserved' for row in map_rows):
                    continue
                snapshot = {'lot_status': reservation.lot.status, 'map': {str(row['id']): row['status'] for row in map_rows}}
                payload = {'reservation': reservation.pk, 'agent': agent.pk, 'broker': broker.pk, 'manager': manager.pk,
                           'client': reservation.client_id, 'lot': reservation.lot_id, 'project': reservation.lot.subdivision.name,
                           'sale_date': sale_date.isoformat(), 'total_contract_price': str(reservation.lot.price),
                           'notes': MARKER + json.dumps(snapshot, sort_keys=True)}
                for role in rates:
                    payload[role + '_commission_percent'] = str(rates[role])
                if not reservation.moved_to_sales_at:
                    reservation.moved_to_sales_at = timezone.now()
                    reservation.save(update_fields=['moved_to_sales_at'])
                serializer = SaleTransactionSerializer(data=payload)
                serializer.is_valid(raise_exception=True)
                sale = serializer.save()
                problem = validate_sale_conversion(sale, exclude_sale_id=sale.pk)
                if problem:
                    raise CommandError(problem)
                snapshot['sale'] = {field: str(getattr(sale, field)) for field in (
                    'reservation_id', 'agent_id', 'broker_id', 'manager_id', 'client_id', 'lot_id',
                    'project', 'developer', 'sale_date', 'total_contract_price', 'agent_commission',
                    'broker_commission', 'manager_commission', 'created_by_id')}
                sale.notes = MARKER + json.dumps(snapshot, sort_keys=True)
                sale.save(update_fields=['notes'])
                apply_sale_conversion(sale)
                created.append(sale.pk)
                used_lots.add(reservation.lot_id)
                counts[chosen] += 1
            rows = SaleTransaction.objects.filter(pk__in=created)
            totals = rows.aggregate(price=Sum('total_contract_price'), agent=Sum('agent_commission'), broker=Sum('broker_commission'), manager=Sum('manager_commission'))
            if opts['csv_path']:
                fields = ('reservation_id', 'lot_id', 'client_id', 'agent_id', 'broker_id', 'manager_id',
                          'project', 'sale_date', 'total_contract_price', 'agent_commission',
                          'broker_commission', 'manager_commission')
                try:
                    with open(opts['csv_path'], 'x', encoding='utf-8-sig', newline='') as output:
                        writer = csv.DictWriter(output, fieldnames=fields)
                        writer.writeheader()
                        writer.writerows(rows.order_by('sale_date', 'pk').values(*fields))
                except OSError as exc:
                    raise CommandError('Could not create CSV (existing files are never overwritten): ' + str(exc)) from exc
                self.stdout.write('CSV written to ' + opts['csv_path'])
            self.stdout.write(('DRY RUN: ' if opts['dry_run'] else '') + f'{len(created)} sales; totals: {totals}')
            for month in months:
                self.stdout.write(f'{month:%Y-%m}: {counts[month]}')
            for year in sorted({m.year for m in months}):
                self.stdout.write(f'{year}: {sum(counts[m] for m in months if m.year == year)}')
            self.stdout.write('Months with zero eligible sales remain empty; reservation dates and inventory are never fabricated.')
            if opts['dry_run']:
                transaction.set_rollback(True)

    def remove(self, dry_run):
        from accounts.models import BlueprintLot
        with transaction.atomic():
            sales = list(SaleTransaction.objects.select_related('lot').filter(notes__startswith=MARKER).order_by('pk'))
            # Refuse cleanup on drift, rather than overwriting subsequent legitimate changes.
            for sale in sales:
                try:
                    snapshot = json.loads(sale.notes[len(MARKER):])
                    if not sale.lot or sale.lot.status != 'sold' or SaleTransaction.objects.filter(lot=sale.lot).exclude(pk=sale.pk).exists():
                        raise ValueError('lot or sale changed')
                    if any(str(getattr(sale, field)) != value for field, value in snapshot['sale'].items()):
                        raise ValueError('sale changed')
                    current = {str(row['id']): row['status'] for row in matching_blueprint_lots_for_lot(sale.lot).values('id', 'status')}
                    if set(current) != set(snapshot['map']) or any(status != 'sold' for status in current.values()):
                        raise ValueError('blueprint changed')
                except (ValueError, KeyError, TypeError) as exc:
                    raise CommandError(f'Refusing cleanup for sale {sale.pk}: {exc}') from exc
            for sale in sales:
                snapshot = json.loads(sale.notes[len(MARKER):])
                sale.lot.status = snapshot['lot_status']
                sale.lot.save(update_fields=['status'])
                for pk, status in snapshot['map'].items():
                    BlueprintLot.objects.filter(pk=pk).update(status=status)
                sale.delete()
            self.stdout.write(('DRY RUN: ' if dry_run else '') + f'Removed {len(sales)} marked sales and restored their lot statuses.')
            if dry_run:
                transaction.set_rollback(True)


