from datetime import timedelta
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase
from .models import Blueprint, BlueprintLot, Lot, Notification, PropertyTrippingSchedule, ReservationRequest, Subdivision, User


@override_settings(SECURE_SSL_REDIRECT=False)
class PropertyTrippingWorkflowTests(APITestCase):
    def setUp(self):
        self.api = APIClient()
        self.agent = User.objects.create_user(username='agent', first_name='Ana', last_name='Agent', role='agent')
        self.other_agent = User.objects.create_user(username='other-agent', role='agent')
        self.client = User.objects.create_user(username='client', first_name='Cara', last_name='Client', role='client')
        self.broker = User.objects.create_user(username='broker', role='broker')
        self.manager = User.objects.create_user(username='manager', role='manager')
        self.admin = User.objects.create_user(username='admin', role='admin')
        self.lot = Lot.objects.create(subdivision=Subdivision.objects.create(name='Green Hills'), block='B1', lot_number=7, area=120, price=250000, status='available')

    def auth(self, user): self.api.force_authenticate(user)
    def request_trip(self):
        self.auth(self.client)
        response = self.api.post('/api/property-trippings/', {'lot_id': self.lot.pk}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['status'], 'pending_assignment')
        self.auth(self.manager)
        assigned = self.api.patch(f'/api/property-trippings/{response.data["id"]}/', {
            'action': 'assign_agent', 'assigned_agent': self.agent.pk,
        }, format='json')
        self.assertEqual(assigned.status_code, 200, assigned.data)
        return PropertyTrippingSchedule.objects.get(pk=response.data['id'])
    def schedule(self, trip):
        self.auth(self.agent)
        return self.api.patch(f'/api/property-trippings/{trip.pk}/', {'action': 'schedule', 'proposed_date': (timezone.localdate() + timedelta(days=2)).isoformat(), 'proposed_time': '10:30', 'meeting_location': 'Main gate'}, format='json')

    def test_strict_workflow_and_notifications(self):
        trip = self.request_trip()
        self.assertEqual(trip.status, 'requested')
        self.assertTrue(Notification.objects.filter(user=self.agent, title='Property tripping assigned to you').exists())
        self.assertEqual(self.schedule(trip).data['status'], 'pending_confirmation')
        self.assertTrue(Notification.objects.filter(user=self.client, title='Property tripping scheduled').exists())
        self.auth(self.agent)
        blocked = self.api.patch(f'/api/property-trippings/{trip.pk}/', {'action': 'request_reservation'}, format='json')
        self.assertEqual(blocked.status_code, 400)
        self.auth(self.client)
        accepted = self.api.patch(f'/api/property-trippings/{trip.pk}/', {'action': 'confirm'}, format='json')
        self.assertEqual(accepted.data['status'], 'confirmed')
        self.auth(self.agent)
        created = self.api.patch(f'/api/property-trippings/{trip.pk}/', {'action': 'request_reservation'}, format='json')
        self.assertEqual(created.status_code, 200, created.data)
        reservation = ReservationRequest.objects.get(pk=created.data['reservation'])
        self.assertEqual(reservation.status, 'pending')
        self.assertEqual(self.api.patch(f'/api/property-trippings/{trip.pk}/', {'action': 'request_reservation'}, format='json').status_code, 400)
        self.assertTrue(Notification.objects.filter(user=self.broker, title='Pending reservation request').exists())
        self.auth(self.manager)
        self.assertEqual(self.api.post(f'/api/reservation-requests/{reservation.pk}/approve/').status_code, 403)
        self.auth(self.broker)
        self.assertEqual(self.api.post(f'/api/reservation-requests/{reservation.pk}/approve/').status_code, 200)
        self.lot.refresh_from_db(); self.assertEqual(self.lot.status, 'reserved')
        self.assertTrue(Notification.objects.filter(user=self.client, title='Reservation approved').exists())
        self.assertTrue(Notification.objects.filter(user=self.agent, title='Reservation approved').exists())

    def test_decline_allows_agent_to_reschedule(self):
        trip = self.request_trip(); self.schedule(trip)
        self.auth(self.client)
        response = self.api.patch(f'/api/property-trippings/{trip.pk}/', {'action': 'decline', 'reschedule_reason': 'Conflict'}, format='json')
        self.assertEqual(response.data['status'], 'declined')
        self.assertEqual(self.schedule(trip).data['status'], 'pending_confirmation')

    def test_permissions_duplicates_and_direct_reservation_bypass(self):
        trip = self.request_trip()
        self.auth(self.client)
        duplicate = self.api.post('/api/property-trippings/', {'lot_id': self.lot.pk, 'assigned_agent': self.agent.pk}, format='json')
        self.assertEqual(duplicate.status_code, 200); self.assertEqual(duplicate.data['id'], trip.pk)
        bypass = self.api.post('/api/reservation-requests/', {'lot_id': self.lot.pk}, format='json')
        self.assertEqual(bypass.status_code, 400)
        self.auth(self.other_agent)
        response = self.api.patch(f'/api/property-trippings/{trip.pk}/', {
            'action': 'schedule', 'proposed_date': (timezone.localdate() + timedelta(days=2)).isoformat(),
            'proposed_time': '10:30', 'meeting_location': 'Main gate',
        }, format='json')
        self.assertEqual(response.status_code, 404)

    def test_unassigned_request_notifies_management_and_client_cannot_assign(self):
        self.auth(self.client)
        response = self.api.post('/api/property-trippings/', {'lot_id': self.lot.pk, 'assigned_agent': self.agent.pk}, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['status'], 'pending_assignment')
        self.assertIsNone(response.data['assigned_agent'])
        self.assertTrue(Notification.objects.filter(user=self.admin, title='Property tripping needs an agent').exists())
        self.assertTrue(Notification.objects.filter(user=self.manager, title='Property tripping needs an agent').exists())
        denied = self.api.patch(f'/api/property-trippings/{response.data["id"]}/', {
            'action': 'assign_agent', 'assigned_agent': self.agent.pk,
        }, format='json')
        self.assertEqual(denied.status_code, 403)

    def test_existing_subdivision_assignment_is_reused(self):
        other_lot = Lot.objects.create(
            subdivision=self.lot.subdivision, block='B2', lot_number=8,
            area=130, price=300000, status='available',
        )
        PropertyTrippingSchedule.objects.create(
            lot=other_lot, client=self.client, assigned_agent=self.agent, status='cancelled',
        )
        self.auth(self.client)
        response = self.api.post('/api/property-trippings/', {'lot_id': self.lot.pk}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['status'], 'requested')
        self.assertEqual(response.data['assigned_agent'], self.agent.pk)

    def test_blueprint_lot_uuid_creates_tripping_without_integer_lookup_error(self):
        blueprint = Blueprint.objects.create(title='UUID Estates', status='published')
        blueprint_lot = BlueprintLot.objects.create(
            blueprint=blueprint, block_number='U1', lot_number='12',
            coordinates=[[0, 0], [1, 0], [1, 1]], status='available',
        )
        self.auth(self.client)
        response = self.api.post('/api/property-trippings/', {'lot_id': str(blueprint_lot.pk)}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['lot_number'], 12)
        self.assertEqual(response.data['status'], 'pending_assignment')
