from unittest.mock import patch

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .models import Lot, Notification, ReservationRequest, Subdivision, User


@override_settings(
    SECURE_SSL_REDIRECT=False,
    PASSWORD_HASHERS=['django.contrib.auth.hashers.MD5PasswordHasher'],
)
class BrokerApprovalNotificationTests(TestCase):
    def setUp(self):
        self.api = APIClient()
        self.admin = User.objects.create_user(username='admin', first_name='Ada', last_name='Admin', role='admin')
        self.second_admin = User.objects.create_user(username='admin2', role='admin')
        self.broker = User.objects.create_user(username='broker', first_name='Imari', last_name='Calado', role='broker')
        self.manager = User.objects.create_user(username='manager', role='manager')
        self.client = User.objects.create_user(username='ivan', first_name='Ivan', last_name='Aguiwas', role='client')
        subdivision = Subdivision.objects.create(name='ST. JUDE-4B')
        self.lot = Lot.objects.create(subdivision=subdivision, block='Block 1', lot_number=13, area=100, price=1)

    def create_reservation(self):
        return ReservationRequest.objects.create(client=self.client, lot=self.lot)

    @patch('accounts.views.sync_blueprint_lot_status')
    def test_broker_approval_notifies_each_admin_once_and_preserves_client_notification(self, _sync):
        reservation = self.create_reservation()
        self.api.force_authenticate(self.broker)
        first = self.api.post(f'/api/reservation-requests/{reservation.pk}/approve/')
        second = self.api.post(f'/api/reservation-requests/{reservation.pk}/approve/')

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        admin_notifications = Notification.objects.filter(title='Reservation Approved')
        self.assertEqual(admin_notifications.count(), 2)
        self.assertEqual(set(admin_notifications.values_list('user_id', flat=True)), {self.admin.id, self.second_admin.id})
        message = admin_notifications.first().message
        for expected in ['Imari Calado', 'Ivan Aguiwas', 'Block 1', 'Lot 13', 'ST. JUDE-4B', 'UTC']:
            self.assertIn(expected, message)
        self.assertEqual(Notification.objects.filter(user=self.client, title='Reservation approved').count(), 1)
        self.api.force_authenticate(self.admin)
        notification = self.api.get('/api/notifications/').data[0]
        self.assertEqual(notification['notification_type'], 'reservation')
        self.assertEqual(notification['details']['client_name'], 'Ivan Aguiwas')
        self.assertEqual(notification['details']['broker_name'], 'Imari Calado')
        self.assertEqual(notification['details']['subdivision'], 'ST. JUDE-4B')
        self.assertEqual(notification['details']['reservation_status'], 'approved')

    @patch('accounts.views.sync_blueprint_lot_status')
    def test_non_broker_approval_does_not_notify_admin(self, _sync):
        reservation = self.create_reservation()
        self.api.force_authenticate(self.manager)
        response = self.api.post(f'/api/reservation-requests/{reservation.pk}/approve/')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(Notification.objects.filter(title='Reservation Approved').exists())

    @patch('accounts.views.sync_blueprint_lot_status')
    def test_broker_decline_does_not_notify_admin(self, _sync):
        reservation = self.create_reservation()
        self.api.force_authenticate(self.broker)
        response = self.api.post(f'/api/reservation-requests/{reservation.pk}/decline/')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(Notification.objects.filter(title='Reservation Approved').exists())

    def test_notification_api_is_owner_scoped_and_supports_mark_read(self):
        own = Notification.objects.create(user=self.admin, title='Own', message='Visible')
        other = Notification.objects.create(user=self.broker, title='Other', message='Hidden')
        self.assertEqual(self.api.get('/api/notifications/').status_code, 401)
        self.api.force_authenticate(self.admin)
        listing = self.api.get('/api/notifications/')
        self.assertEqual([item['id'] for item in listing.data], [own.id])
        self.assertEqual(self.api.patch(f'/api/notifications/{other.id}/read/').status_code, 404)
        self.assertEqual(self.api.patch(f'/api/notifications/{own.id}/read/').status_code, 200)
        own.refresh_from_db()
        self.assertTrue(own.is_read)
