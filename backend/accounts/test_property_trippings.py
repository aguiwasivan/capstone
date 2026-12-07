from datetime import time, timedelta

from django.utils import timezone
from django.test import override_settings
from rest_framework.test import APIClient, APITestCase

from .models import Lot, Notification, PropertyTrippingHistory, PropertyTrippingSchedule, ReservationRequest, Subdivision, User


@override_settings(SECURE_SSL_REDIRECT=False)
class PropertyTrippingWorkflowTests(APITestCase):
    def setUp(self):
        self.api = APIClient()
        self.agent = User.objects.create_user(username='trip-agent', password='x', role='agent')
        self.other_agent = User.objects.create_user(username='other-agent', password='x', role='agent')
        self.client_user = User.objects.create_user(username='trip-client', password='x', role='client')
        self.other_client = User.objects.create_user(username='other-client', password='x', role='client')
        self.broker = User.objects.create_user(username='trip-broker', password='x', role='broker')
        self.admin = User.objects.create_user(username='trip-admin', password='x', role='admin')
        self.manager = User.objects.create_user(username='trip-manager', password='x', role='manager')
        subdivision = Subdivision.objects.create(name='Trip Hills')
        self.lot = Lot.objects.create(subdivision=subdivision, block='B1', lot_number=7, area=120, status='reserved')
        self.reservation = ReservationRequest.objects.create(
            lot=self.lot, client=self.client_user, assigned_agent=self.agent,
            reviewed_by=self.broker, reviewed_at=timezone.now(), status='approved',
        )

    def authenticate(self, user):
        self.api.force_authenticate(user)

    def proposal(self, reservation=None):
        return {
            'reservation': (reservation or self.reservation).pk,
            'proposed_date': (timezone.localdate() + timedelta(days=2)).isoformat(),
            'proposed_time': '10:30', 'meeting_location': 'CityFavor gate',
            'instructions': 'Bring a valid ID.',
        }

    def create_schedule(self):
        self.authenticate(self.agent)
        response = self.api.post('/api/property-trippings/', self.proposal(), format='json')
        self.assertEqual(response.status_code, 201, response.data)
        return PropertyTrippingSchedule.objects.get(pk=response.data['id'])

    def test_complete_agent_client_workflow_preserves_history_and_notifies(self):
        schedule = self.create_schedule()
        self.assertEqual(schedule.status, 'pending_confirmation')
        self.assertEqual(Notification.objects.filter(user=self.client_user, title='Property tripping proposed').count(), 1)

        self.authenticate(self.client_user)
        response = self.api.patch(f'/api/property-trippings/{schedule.pk}/', {
            'action': 'request_reschedule',
            'preferred_date': (timezone.localdate() + timedelta(days=3)).isoformat(),
            'preferred_time': '14:00', 'reschedule_reason': 'Morning conflict',
        }, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['status'], 'reschedule_requested')
        self.assertTrue(Notification.objects.filter(user=self.agent, title__contains='reschedule requested').exists())

        self.authenticate(self.agent)
        revised = self.proposal()
        revised.update({'action': 'revise', 'proposed_date': (timezone.localdate() + timedelta(days=4)).isoformat()})
        response = self.api.patch(f'/api/property-trippings/{schedule.pk}/', revised, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['status'], 'pending_confirmation')

        self.authenticate(self.client_user)
        response = self.api.patch(f'/api/property-trippings/{schedule.pk}/', {'action': 'confirm'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['status'], 'confirmed')
        self.assertTrue(Notification.objects.filter(user=self.admin, title='Property tripping confirmed').exists())
        self.assertTrue(Notification.objects.filter(user=self.broker, title='Property tripping confirmed').exists())
        self.assertEqual(list(PropertyTrippingHistory.objects.filter(schedule=schedule).values_list('action', flat=True)),
                         ['proposed', 'request_reschedule', 'revise', 'confirm'])

    def test_permissions_approval_duplicate_and_past_rules(self):
        pending = ReservationRequest.objects.create(lot=self.lot, client=self.other_client, assigned_agent=self.agent)
        self.authenticate(self.agent)
        self.assertEqual(self.api.post('/api/property-trippings/', self.proposal(pending), format='json').status_code, 400)
        self.authenticate(self.other_agent)
        self.assertEqual(self.api.post('/api/property-trippings/', self.proposal(), format='json').status_code, 403)
        schedule = self.create_schedule()
        self.assertEqual(self.api.post('/api/property-trippings/', self.proposal(), format='json').status_code, 400)
        self.authenticate(self.other_client)
        self.assertEqual(self.api.patch(f'/api/property-trippings/{schedule.pk}/', {'action': 'confirm'}, format='json').status_code, 404)

    def test_role_scoped_list_visibility(self):
        schedule = self.create_schedule()
        for user, expected in [(self.client_user, 1), (self.agent, 1), (self.broker, 1),
                               (self.admin, 1), (self.manager, 1), (self.other_client, 0), (self.other_agent, 0)]:
            with self.subTest(role=user.role, username=user.username):
                self.authenticate(user)
                response = self.api.get('/api/property-trippings/')
                self.assertEqual(response.status_code, 200)
                self.assertEqual(len(response.data), expected)
        schedule.proposed_date = timezone.localdate() - timedelta(days=1)
        schedule.proposed_time = time(9, 0)
        schedule.status = 'confirmed'
        schedule.save()
        self.authenticate(self.agent)
        response = self.api.patch(f'/api/property-trippings/{schedule.pk}/', {'action': 'complete'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], 'completed')
