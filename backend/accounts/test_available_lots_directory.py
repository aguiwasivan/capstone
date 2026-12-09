from decimal import Decimal

from rest_framework.test import APITestCase

from .models import Lot, Subdivision


class AvailableLotsDirectoryTests(APITestCase):
    def setUp(self):
        # Data migrations seed inventory in the isolated test database. Keep
        # this API test deterministic without affecting any real records.
        Lot.objects.all().delete()
        Subdivision.objects.all().delete()
        self.cotta = Subdivision.objects.create(name='Cotta')
        self.st_jude = Subdivision.objects.create(name='ST. JUDE-4B')
        self.cotta_lot = Lot.objects.create(
            subdivision=self.cotta, block='Block 3', lot_number=48,
            area=120, price=Decimal('1200000.00'), status='available',
        )
        self.st_jude_lot = Lot.objects.create(
            subdivision=self.st_jude, block='7', lot_number=12,
            area=150, price=Decimal('950000.00'), status='available',
        )
        Lot.objects.create(
            subdivision=self.cotta, block='Block 3', lot_number=49,
            area=120, price=Decimal('1200000.00'), status='reserved',
        )
        Lot.objects.create(
            subdivision=self.st_jude, block='7', lot_number=13,
            area=150, price=Decimal('950000.00'), status='sold',
        )

    def directory(self, **params):
        return self.client.get('/api/lots/', {'available': 'true', **params})

    def test_returns_only_available_lots_and_unique_subdivisions(self):
        response = self.directory()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 2)
        self.assertEqual({row['status'] for row in response.data['results']}, {'available'})
        self.assertEqual(
            response.data['subdivisions'],
            [{'id': self.cotta.id, 'name': 'Cotta'}, {'id': self.st_jude.id, 'name': 'ST. JUDE-4B'}],
        )

    def test_subdivision_and_search_filters_work_together(self):
        response = self.directory(subdivision_id=self.cotta.id, search='Block 3')
        self.assertEqual(response.data['count'], 1)
        self.assertEqual(response.data['results'][0]['id'], self.cotta_lot.id)

    def test_searches_lot_area_and_formatted_price(self):
        cases = [
            ('48', self.cotta_lot.id),
            ('120 sqm', self.cotta_lot.id),
            ('120 sq.m.', self.cotta_lot.id),
            ('₱1,200,000', self.cotta_lot.id),
            ('950000', self.st_jude_lot.id),
        ]
        for search, expected_id in cases:
            with self.subTest(search=search):
                response = self.directory(search=search)
                self.assertIn(expected_id, [row['id'] for row in response.data['results']])

    def test_field_specific_searches_use_exact_numeric_matching(self):
        block_ten = Lot.objects.create(
            subdivision=self.cotta, block='Block 10', lot_number=2,
            area=50, price=Decimal('170000.00'), status='available',
        )
        cases = [
            ('block', '3', [self.cotta_lot.id]),
            ('lot_number', '2', [block_ten.id]),
            ('area', '50', [block_ten.id]),
            ('price', 'PHP 170,000', [block_ten.id]),
        ]
        for search_field, search, expected_ids in cases:
            with self.subTest(search_field=search_field):
                response = self.directory(search=search, search_field=search_field)
                self.assertEqual([row['id'] for row in response.data['results']], expected_ids)

    def test_field_specific_search_combines_with_subdivision(self):
        Lot.objects.create(
            subdivision=self.st_jude, block='Block 3', lot_number=99,
            area=99, price=Decimal('99000.00'), status='available',
        )
        response = self.directory(subdivision_id=self.cotta.id, search='3', search_field='block')
        self.assertEqual([row['id'] for row in response.data['results']], [self.cotta_lot.id])

    def test_empty_results_and_pagination(self):
        empty = self.directory(search='does-not-exist')
        self.assertEqual(empty.data['results'], [])
        paged = self.directory(page_size=1, page=2)
        self.assertEqual(paged.data['count'], 2)
        self.assertEqual(paged.data['page'], 2)
        self.assertEqual(len(paged.data['results']), 1)

    def test_status_changes_immediately_change_directory_membership(self):
        self.cotta_lot.status = 'reserved'
        self.cotta_lot.save(update_fields=['status'])
        self.assertNotIn(self.cotta_lot.id, [row['id'] for row in self.directory().data['results']])
        self.cotta_lot.status = 'available'
        self.cotta_lot.save(update_fields=['status'])
        self.assertIn(self.cotta_lot.id, [row['id'] for row in self.directory().data['results']])

    def test_unfiltered_legacy_response_remains_a_list(self):
        response = self.client.get('/api/lots/')
        self.assertIsInstance(response.data, list)
