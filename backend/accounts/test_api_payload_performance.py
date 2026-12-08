import json
from datetime import timedelta

from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from .models import Blueprint, BlueprintLot, Notification, PropertyTrippingSchedule, Subdivision, Lot, User


@override_settings(SECURE_SSL_REDIRECT=False)
class LeanReadEndpointTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.client_user = User.objects.create_user(username='lean-client', role='client')
        cls.agent = User.objects.create_user(username='lean-agent', role='agent')
        cls.blueprint = Blueprint.objects.create(title='Lean Map', status='published', image_url='https://example.test/map.webp')
        BlueprintLot.objects.bulk_create([
            BlueprintLot(blueprint=cls.blueprint, block_number='A', lot_number=str(number), coordinates=[[0, 0], [1, 0], [1, 1]])
            for number in range(1, 101)
        ])
        subdivision = Subdivision.objects.create(name='Lean Map')
        lot = Lot.objects.create(subdivision=subdivision, block='A', lot_number=1, area=100)
        cls.trip = PropertyTrippingSchedule.objects.create(
            lot=lot, client=cls.client_user, assigned_agent=cls.agent, status='pending_confirmation',
            proposed_by=cls.agent, proposed_date=timezone.localdate() + timedelta(days=1),
            proposed_time='10:00', meeting_location='Gate',
        )
        Notification.objects.bulk_create([
            Notification(user=cls.client_user, title=f'Notice {number}', message='Unread')
            for number in range(50)
        ])

    def setUp(self):
        self.api = APIClient()
        self.api.force_authenticate(self.client_user)

    def test_compact_blueprints_omit_duplicate_polygon_payload(self):
        full = self.api.get('/api/blueprints/')
        with CaptureQueriesContext(connection) as queries:
            compact = self.api.get('/api/blueprints/?compact=true')
        self.assertEqual(compact.status_code, 200)
        self.assertEqual(compact.data[0]['lots'], [])
        self.assertEqual(compact.data[0]['blueprint_lots'], [])
        self.assertLessEqual(len(queries), 2)
        compact_bytes = len(json.dumps(compact.data, default=str))
        full_bytes = len(json.dumps(full.data, default=str))
        print(f'BENCH blueprint-list: full={full_bytes}B compact={compact_bytes}B reduction={(1 - compact_bytes / full_bytes) * 100:.1f}% queries={len(queries)}')
        self.assertLess(compact_bytes, full_bytes / 5)

    def test_badge_endpoints_return_counts_without_full_records(self):
        with CaptureQueriesContext(connection) as notification_queries:
            notifications = self.api.get('/api/notifications/unread-count/')
        with CaptureQueriesContext(connection) as tripping_queries:
            trippings = self.api.get('/api/property-trippings/?status=pending_confirmation&count_only=true')
        self.assertEqual(notifications.data, {'count': 50})
        self.assertEqual(trippings.data, {'count': 1})
        self.assertLessEqual(len(notification_queries), 1)
        self.assertLessEqual(len(tripping_queries), 1)

    def test_property_tripping_list_uses_two_bounded_queries(self):
        with CaptureQueriesContext(connection) as queries:
            response = self.api.get('/api/property-trippings/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertLessEqual(len(queries), 2)
        print(f'BENCH property-trippings: queries={len(queries)} records={len(response.data)}')
