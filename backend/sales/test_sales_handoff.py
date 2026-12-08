from datetime import date
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import Lot, ReservationRequest, SaleTransaction, Subdivision, User


class ApprovedReservationSalesWorkflowTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(username='sales-admin', password='test', role='admin')
        self.manager = User.objects.create_user(username='sales-manager', password='test', role='manager')
        self.client_user = User.objects.create_user(
            username='buyer', first_name='Maria', last_name='Santos', role='client',
        )
        self.agent = User.objects.create_user(username='agent', role='agent')
        self.subdivision = Subdivision.objects.create(name='Green Village')
        self.lot = Lot.objects.create(
            subdivision=self.subdivision, block='B', lot_number=12, area=120,
            price=Decimal('2500000'), status='reserved',
        )
        self.reservation = ReservationRequest.objects.create(
            lot=self.lot, client=self.client_user, assigned_agent=self.agent,
            reviewed_by=self.manager, reviewed_at=timezone.now(), status='approved',
        )
        self.client.force_authenticate(self.admin)

    def sale_payload(self):
        return {
            'reservation': self.reservation.pk,
            'project': self.subdivision.name,
            'sale_date': date.today().isoformat(),
            'total_contract_price': '2500000.00',
        }

    def test_pending_list_contains_approved_reservation_details(self):
        response = self.client.get('/api/approved-reservations/?state=pending')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['client_full_name'], 'Maria Santos')
        self.assertEqual(response.data[0]['lot']['subdivision_name'], 'Green Village')
        self.assertEqual(response.data[0]['lot']['area'], 120)

    def test_only_admin_can_view_or_move_reservations(self):
        self.client.force_authenticate(self.manager)
        self.assertEqual(self.client.get('/api/approved-reservations/').status_code, 403)
        self.assertEqual(
            self.client.post(f'/api/approved-reservations/{self.reservation.pk}/move-to-sales/').status_code,
            403,
        )

    def test_move_is_explicit_and_cannot_be_repeated(self):
        url = f'/api/approved-reservations/{self.reservation.pk}/move-to-sales/'
        first = self.client.post(url)
        self.assertEqual(first.status_code, 200)
        self.reservation.refresh_from_db()
        self.assertIsNotNone(self.reservation.moved_to_sales_at)
        self.assertEqual(self.reservation.moved_to_sales_by, self.admin)
        self.assertEqual(self.client.get('/api/approved-reservations/?state=pending').data, [])
        self.assertEqual(len(self.client.get('/api/approved-reservations/?state=moved').data), 1)
        self.assertEqual(self.client.post(url).status_code, 409)
        self.reservation.refresh_from_db()
        self.assertEqual(self.reservation.status, 'approved')
        self.assertEqual(self.lot.status, 'reserved')

    def test_unmoved_reservation_cannot_be_recorded_as_sale(self):
        response = self.client.post('/api/sales-transactions/', self.sale_payload(), format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('Move this approved reservation', str(response.data))
        self.assertFalse(SaleTransaction.objects.exists())

    def test_moved_reservation_creates_one_linked_sale_only(self):
        self.client.post(f'/api/approved-reservations/{self.reservation.pk}/move-to-sales/')
        first = self.client.post('/api/sales-transactions/', self.sale_payload(), format='json')
        self.assertEqual(first.status_code, 201, first.data)
        sale = SaleTransaction.objects.get()
        self.assertEqual(sale.reservation, self.reservation)
        self.assertEqual(sale.client, self.client_user)
        self.assertEqual(sale.lot, self.lot)
        self.assertEqual(sale.agent, self.agent)
        self.assertEqual(self.client.post('/api/sales-transactions/', self.sale_payload(), format='json').status_code, 400)
        self.assertEqual(SaleTransaction.objects.count(), 1)
        self.reservation.refresh_from_db()
        self.assertEqual(self.reservation.status, 'approved')

    def test_database_constraint_prevents_duplicate_linked_sales(self):
        self.reservation.moved_to_sales_at = timezone.now()
        self.reservation.save(update_fields=['moved_to_sales_at'])
        SaleTransaction.objects.create(
            reservation=self.reservation, project='First', sale_date=date.today(),
            total_contract_price=Decimal('1'),
        )
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                SaleTransaction.objects.create(
                    reservation=self.reservation, project='Second', sale_date=date.today(),
                    total_contract_price=Decimal('1'),
                )
