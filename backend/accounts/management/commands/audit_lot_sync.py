"""Aggregate-only identity audit. Never repairs or writes application records."""
import json
from collections import defaultdict
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from accounts.models import BlueprintLot, Lot
from accounts.analytics_sync import lot_identity_number


class Command(BaseCommand):
    help = 'Read-only aggregate audit of published blueprint/inventory status correspondence.'

    def handle(self, *args, **options):
        if connection.vendor != 'postgresql':
            raise CommandError('This audit requires PostgreSQL read-only transaction enforcement.')
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute('SET TRANSACTION READ ONLY')
                cursor.execute("SET LOCAL statement_timeout = '15000ms'")
            inventory = defaultdict(list)
            for row in Lot.objects.values('subdivision__name', 'block', 'lot_number', 'status'):
                inventory[(row['subdivision__name'], row['block'], row['lot_number'])].append(row['status'])
            mapped = defaultdict(list)
            non_numeric = 0
            for row in BlueprintLot.objects.filter(blueprint__status='published').exclude(status='open_space').values(
                'blueprint__title', 'block_number', 'lot_number', 'status'):
                number = lot_identity_number(row['lot_number'])
                if number is None:
                    non_numeric += 1
                    continue
                mapped[(row['blueprint__title'] or 'Subdivision Blueprint', row['block_number'], number)].append(row['status'])
            unique_matches = [(states[0], inventory[key][0]) for key, states in mapped.items()
                              if len(states) == 1 and len(inventory.get(key, [])) == 1]
            report = {
                'published_numeric_identities': len(mapped),
                'ambiguous_map_identities': sum(len(states) > 1 for states in mapped.values()),
                'ambiguous_inventory_identities': sum(len(states) > 1 for states in inventory.values()),
                'missing_inventory_matches': sum(key not in inventory for key in mapped),
                'non_numeric_map_records': non_numeric,
                'unique_matches': len(unique_matches),
                'status_disagreements': sum(a != b for a, b in unique_matches),
            }
        self.stdout.write(json.dumps(report, sort_keys=True))
