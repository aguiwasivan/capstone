from datetime import date
from decimal import Decimal
from unittest.mock import patch

from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import Lot, ReservationRequest, SaleTransaction, Subdivision, User
from .serializers import SaleTransactionSerializer
from .views import (
    _cached_random_forest_predict_value,
    build_model_comparison_response,
    forecast_metrics,
    random_forest_predict_value,
    recursive_random_forest_forecast,
    walk_forward_validation,
)


class SalesForecastViewTests(APITestCase):
    def setUp(self):
        _cached_random_forest_predict_value.cache_clear()

    def test_identical_inputs_reuse_prediction_and_changed_inputs_retrain(self):
        from sales.views import RandomForestRegressor
        with patch('sales.views.RandomForestRegressor', wraps=RandomForestRegressor) as model:
            values = list(range(6))
            first = random_forest_predict_value(values)
            self.assertEqual(first, random_forest_predict_value(values))
            self.assertEqual(model.call_count, 1)
            values[-1] = 100
            random_forest_predict_value(values)
            self.assertEqual(model.call_count, 2)

    def test_long_validation_uses_latest_year_without_future_data(self):
        seen = []
        values = list(range(60))
        def predict(prefix):
            seen.append(prefix)
            return prefix[-1]
        metrics = walk_forward_validation(values, predict)
        self.assertEqual(metrics['validation_points'], 12)
        self.assertEqual(seen, [values[:index] for index in range(48, 60)])

    def history(self, count=8):
        return [
            {'month': f'2025-{month:02d}', 'total_sales': 100000 * month}
            for month in range(1, count + 1)
        ]

    def test_forecast_uses_real_random_forest(self):
        response = self.client.post('/api/sales/forecast/', self.history(), format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['model'], 'Random Forest')
        self.assertEqual(response.data['formula']['lag_months'], 3)
        self.assertEqual(response.data['formula']['n_estimators'], 100)
        self.assertGreater(response.data['predicted_next_month'], 0)
        self.assertEqual(response.data['trend'], 'decreasing')
        self.assertNotIn('damped_trend', response.data['formula'])

    def test_forecast_rejects_insufficient_history(self):
        for count in [1, 2, 5]:
            with self.subTest(months=count):
                response = self.client.post('/api/sales/forecast/', self.history(count), format='json')
                self.assertEqual(response.status_code, 400)
                self.assertIn('6 months', response.data['detail'])

    def test_invalid_numeric_values_are_rejected(self):
        for value in ['NaN', 'Infinity', '-Infinity', '-1', 'bad']:
            with self.subTest(value=value):
                rows = self.history()
                rows[0]['total_sales'] = value
                response = self.client.post('/api/sales/forecast/', rows, format='json')
                self.assertEqual(response.status_code, 400)

    def test_duplicate_or_missing_months_are_rejected(self):
        for month in ['2025-01', '2025-10', '2025-2']:
            rows = self.history()
            rows[1]['month'] = month
            response = self.client.post('/api/sales/forecast/', rows, format='json')
            self.assertEqual(response.status_code, 400)

    def test_repeatable_and_zero_predictions(self):
        values = [Decimal(row['total_sales']) for row in self.history()]
        self.assertEqual(random_forest_predict_value(values), random_forest_predict_value(values))
        self.assertEqual(random_forest_predict_value([0] * 6), 0)

    def test_recursive_forecast_feeds_each_prediction_into_the_next_month(self):
        with patch('sales.views.random_forest_predict_value', side_effect=lambda values: Decimal(values[-1]) + 1):
            self.assertEqual(
                recursive_random_forest_forecast([1, 2, 3, 4, 5, 6]),
                [Decimal(value) for value in range(7, 13)],
            )

    def test_validation_only_uses_past_observations(self):
        seen = []

        def predict(values):
            seen.append(list(values))
            return values[-1]

        values = list(range(8))
        metrics = walk_forward_validation(values, predict)
        self.assertEqual(seen, [values[:6], values[:7]])
        self.assertEqual(metrics['validation_points'], 2)
        self.assertEqual(metrics['mae'], '1.00')

    def test_metrics_include_wape_and_exclude_zero_actuals_from_mape_only(self):
        metrics = forecast_metrics(
            [Decimal('0'), Decimal('100'), Decimal('200')],
            [Decimal('50'), Decimal('80'), Decimal('250')],
        )
        self.assertEqual(metrics['mae'], '40.00')
        self.assertEqual(metrics['mape'], '22.50')
        self.assertEqual(metrics['wape'], '40.00')
        self.assertEqual(metrics['mape_evaluated_points'], 2)
        self.assertEqual(metrics['mape_excluded_zero_actuals'], 1)

    @patch('sales.views.RandomForestRegressor', None)
    def test_missing_dependency_returns_no_prediction(self):
        response = self.client.post('/api/sales/forecast/', self.history(), format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('Random Forest', response.data['detail'])


class ApprovingBrokerAssignmentTests(APITestCase):
    def setUp(self):
        self.client_user = User.objects.create(username='buyer-broker-test', role='client')
        self.broker_a = User.objects.create(
            username='broker-a', first_name='Broker', last_name='Alpha', role='broker',
        )
        self.broker_b = User.objects.create(username='broker-b', role='broker')
        self.manager = User.objects.create(username='manager-reviewer', role='manager')
        self.agent = User.objects.create(username='assigned-agent', role='agent')
        self.lot = Lot.objects.create(
            block='A', lot_number=101, area=100, price=Decimal('1000000'), status='reserved',
        )

    def reservation(self, reviewer):
        return ReservationRequest.objects.create(
            lot=self.lot,
            client=self.client_user,
            status='approved',
            reviewed_by=reviewer,
            assigned_agent=self.agent,
            moved_to_sales_at=timezone.now(),
        )

    def sale_payload(self, reservation, **overrides):
        payload = {
            'reservation': reservation.pk,
            'project': 'Broker assignment test',
            'sale_date': date.today(),
            'total_contract_price': '1000000.00',
            'broker': self.broker_b.pk,
        }
        payload.update(overrides)
        return payload

    def test_sale_uses_approving_broker_and_ignores_submitted_broker(self):
        reservation = self.reservation(self.broker_a)
        serializer = SaleTransactionSerializer(data=self.sale_payload(reservation))
        self.assertTrue(serializer.is_valid(), serializer.errors)
        sale = serializer.save()
        self.assertEqual(sale.broker, self.broker_a)
        self.assertEqual(sale.agent, self.agent)

    def test_manager_approval_does_not_assign_a_broker(self):
        reservation = self.reservation(self.manager)
        serializer = SaleTransactionSerializer(data=self.sale_payload(reservation))
        self.assertTrue(serializer.is_valid(), serializer.errors)
        sale = serializer.save()
        self.assertIsNone(sale.broker)

    def test_updating_linked_sale_restores_real_approving_broker(self):
        reservation = self.reservation(self.broker_a)
        sale = SaleTransaction.objects.create(
            reservation=reservation,
            lot=self.lot,
            client=self.client_user,
            broker=self.broker_b,
            project='Historical value',
            sale_date=date.today(),
            total_contract_price=Decimal('1000000'),
        )
        serializer = SaleTransactionSerializer(
            sale,
            data={'project': 'Updated', 'broker': self.broker_b.pk},
            partial=True,
        )
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.save().broker, self.broker_a)

    def test_updating_unlinked_historical_sale_preserves_existing_broker(self):
        sale = SaleTransaction.objects.create(
            broker=self.broker_b,
            project='Historical sale',
            sale_date=date.today(),
            total_contract_price=Decimal('500000'),
        )
        serializer = SaleTransactionSerializer(
            sale,
            data={'project': 'Updated historical sale', 'broker': self.broker_a.pk},
            partial=True,
        )
        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()
        sale.refresh_from_db()
        self.assertEqual(sale.broker, self.broker_b)


class SalesPredictionAnalyticsTests(APITestCase):
    def setUp(self):
        clock = patch('sales.views.timezone.localdate', return_value=date(2025, 9, 1))
        clock.start()
        self.addCleanup(clock.stop)
        self.agent = User.objects.create(username='forecast-agent', role='agent')
        self.other_agent = User.objects.create(username='other-agent', role='agent')
        for month in range(1, 9):
            SaleTransaction.objects.create(
                agent=self.agent, project='Forecast project', sale_date=date(2025, month, 1),
                total_contract_price=month * 100000, agent_commission=month * 1000,
            )
        SaleTransaction.objects.create(
            agent=self.other_agent, project='Other project', sale_date=date(2025, 1, 1),
            total_contract_price=9999999,
        )
        self.client.force_authenticate(self.agent)

    def test_prediction_cache_tracks_database_changes_and_analytics_stays_current(self):
        _cached_random_forest_predict_value.cache_clear()
        first = self.client.get('/api/sales-predictions/').data
        misses = _cached_random_forest_predict_value.cache_info().misses
        self.assertEqual(first, self.client.get('/api/sales-predictions/').data)
        self.assertEqual(_cached_random_forest_predict_value.cache_info().misses, misses)
        SaleTransaction.objects.filter(agent=self.agent, sale_date__month=8).update(total_contract_price=900000)
        changed = self.client.get('/api/sales-predictions/').data
        changed_august = next(row for row in changed['history'] if row['period'] == '2025-08')
        self.assertEqual(changed_august['total_contract_price'], '900000.00')
        self.assertGreater(_cached_random_forest_predict_value.cache_info().misses, misses)
        analytics = self.client.get('/api/sales-analytics/')
        self.assertEqual(analytics.status_code, 200)
        self.assertEqual(analytics.data['summary']['total_sales'], 8)
        self.assertEqual(analytics.data['summary']['total_contract_price'], Decimal('3700000'))

    def test_chart_metrics_and_forecast_use_random_forest_and_respect_scope(self):
        response = self.client.get('/api/sales-predictions/')
        self.assertEqual(response.status_code, 200)
        data = response.data
        comparison = data['model_comparison']
        self.assertEqual(comparison['selected_model'], 'random_forest')
        self.assertEqual(comparison['selected_model_label'], 'Random Forest')
        self.assertEqual(comparison['metrics']['random_forest']['validation_points'], 2)
        self.assertIn('wape', comparison['metrics']['random_forest'])
        self.assertEqual(comparison['backtest']['period_start'], '2025-07')
        self.assertEqual(comparison['backtest']['period_end'], '2025-08')
        self.assertEqual(len(comparison['backtest']['chart']), 2)
        self.assertEqual(comparison['backtest']['training_records'], 8)
        self.assertEqual(comparison['backtest']['last_training_period'], '2025-08')
        self.assertIn('naive_last_value', comparison['metrics'])
        self.assertNotIn('damped_holt', comparison['metrics'])
        self.assertEqual(data['history'][0]['total_contract_price'], '100000.00')
        self.assertEqual([row['period'] for row in data['forecast']], [
            '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03',
        ])
        self.assertEqual(comparison['line_chart'][-1]['period'], '2026-03')
        self.assertIsNotNone(comparison['line_chart'][-1]['random_forest'])
        self.assertGreater(Decimal(data['forecast'][0]['predicted_agent_commission']), 0)

    def test_current_month_actual_is_displayed_but_excluded_from_forecast_training(self):
        SaleTransaction.objects.create(
            agent=self.agent, project='Current month sale', sale_date=date(2025, 9, 7),
            total_contract_price=Decimal('123456.78'), agent_commission=Decimal('1234.56'),
        )
        with patch('sales.views.random_forest_predict_value', wraps=random_forest_predict_value) as predict:
            data = self.client.get('/api/sales-predictions/').data

        current_actual = data['history'][-1]
        self.assertEqual(current_actual['period'], '2025-09')
        self.assertEqual(current_actual['total_sales'], 1)
        self.assertEqual(current_actual['total_contract_price'], '123456.78')
        self.assertTrue(current_actual['is_month_to_date'])
        self.assertEqual(data['model_comparison']['line_chart'][-7]['period'], '2025-09')
        self.assertEqual(data['forecast'][0]['period'], '2025-10')
        self.assertNotIn('2025-09', [row['period'] for row in data['forecast']])
        # The first recursive forecast starts from eight completed months; the
        # partial ninth month is displayed but excluded from model training.
        self.assertEqual(len(predict.call_args_list[0].args[0]), 8)

    def test_absent_current_month_is_displayed_as_zero_month_to_date(self):
        data = self.client.get('/api/sales-predictions/').data
        current_actual = data['history'][-1]
        self.assertEqual(current_actual['period'], '2025-09')
        self.assertEqual(current_actual['total_sales'], 0)
        self.assertEqual(current_actual['total_contract_price'], '0.00')
        self.assertTrue(current_actual['is_month_to_date'])
        periods = [row['period'] for row in data['model_comparison']['line_chart']]
        self.assertEqual(periods[-7:], [
            '2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03',
        ])

    def test_current_month_actual_includes_all_recorded_transactions_in_month(self):
        SaleTransaction.objects.create(
            agent=self.agent, project='Later current-month sale', sale_date=date(2025, 9, 30),
            total_contract_price=Decimal('999999.00'),
        )
        with patch('sales.views.timezone.localdate', return_value=date(2025, 9, 7)):
            data = self.client.get('/api/sales-predictions/').data

        current_actual = data['history'][-1]
        self.assertEqual(current_actual['period'], '2025-09')
        self.assertEqual(current_actual['total_sales'], 1)
        self.assertEqual(current_actual['total_contract_price'], '999999.00')

    def test_actual_history_excludes_transactions_from_future_calendar_months(self):
        SaleTransaction.objects.create(
            agent=self.agent, project='Next-month sale', sale_date=date(2025, 10, 1),
            total_contract_price=Decimal('999999.00'),
        )
        data = self.client.get('/api/sales-predictions/').data

        self.assertNotIn('2025-10', [row['period'] for row in data['history']])

    def test_forecast_calendar_ranges_exclude_current_month_and_cross_years(self):
        scenarios = [
            (date(2026, 12, 6), ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06']),
            (date(2027, 1, 6), ['2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07']),
            (date(2027, 6, 6), ['2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12']),
        ]
        for today, expected_periods in scenarios:
            with self.subTest(today=today), patch('sales.views.timezone.localdate', return_value=today), patch(
                'sales.views.random_forest_predict_value', return_value=Decimal('100')
            ):
                data = build_model_comparison_response(SaleTransaction.objects.filter(agent=self.agent))
                self.assertEqual([row['period'] for row in data['forecast']], expected_periods)
                self.assertEqual(len(data['forecast']), 6)
                self.assertNotIn(today.strftime('%Y-%m'), expected_periods)
                self.assertEqual(data['history'][-1]['period'], today.strftime('%Y-%m'))
                self.assertTrue(data['history'][-1]['is_month_to_date'])
    def test_demonstration_sales_are_identified_without_changing_actual_values(self):
        sale = SaleTransaction.objects.get(agent=self.agent, sale_date__month=1)
        sale.notes = 'CITYFAVOR_DUMMY_SALE_V1:{"test": true}'
        sale.save(update_fields=['notes'])

        data = self.client.get('/api/sales-predictions/').data

        self.assertEqual(data['history'][0]['total_contract_price'], '100000.00')
        self.assertEqual(data['history'][0]['demonstration_sales'], 1)
        self.assertEqual(data['history'][0]['data_source'], 'demonstration')

    def test_missing_completed_database_month_is_zero_filled(self):
        SaleTransaction.objects.filter(agent=self.agent, sale_date__month=4).delete()
        data = self.client.get('/api/sales-predictions/').data
        self.assertEqual(data['history'][3]['period'], '2025-04')
        self.assertEqual(data['history'][3]['total_contract_price'], '0.00')

    @patch('sales.views.timezone.localdate', return_value=date(2025, 6, 1))
    def test_short_history_returns_limitation_and_no_fake_forecast(self, clock):
        SaleTransaction.objects.filter(agent=self.agent, sale_date__month__gt=5).delete()
        data = self.client.get('/api/sales-predictions/').data
        self.assertEqual(data['forecast'], [])
        self.assertIsNone(data['model_comparison']['selected_model'])
        self.assertIn('6 completed monthly', data['data_limitation_message'])


class SubdivisionSalesPredictionTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create(username='scope-admin', role='admin')
        self.cotta = Subdivision.objects.create(name='Cotta')
        self.st_jude = Subdivision.objects.create(name='St. Jude')
        self.cotta_lot = Lot.objects.create(
            subdivision=self.cotta, block='A', lot_number=1, area=100, price=100000,
        )
        self.st_jude_lot = Lot.objects.create(
            subdivision=self.st_jude, block='B', lot_number=1, area=100, price=200000,
        )
        for month in range(1, 8):
            SaleTransaction.objects.create(
                lot=self.cotta_lot, project='legacy display value', sale_date=date(2025, month, 1),
                total_contract_price=month * 100000,
            )
            SaleTransaction.objects.create(
                lot=self.st_jude_lot, project='Cotta', sale_date=date(2025, month, 1),
                total_contract_price=month * 200000,
            )
        self.client.force_authenticate(self.admin)

    @patch('sales.views.timezone.localdate', return_value=date(2025, 8, 10))
    def test_individual_scope_uses_lot_subdivision_and_does_not_mix_sales(self, clock):
        cotta = self.client.get(f'/api/sales-predictions/?subdivision_id={self.cotta.pk}')
        st_jude = self.client.get(f'/api/sales-predictions/?subdivision_id={self.st_jude.pk}')

        self.assertEqual(cotta.status_code, 200)
        self.assertEqual(cotta.data['scope']['subdivision_name'], 'Cotta')
        self.assertEqual(cotta.data['history'][0]['total_contract_price'], '100000.00')
        self.assertEqual(st_jude.data['history'][0]['total_contract_price'], '200000.00')
        self.assertNotEqual(cotta.data['forecast'], st_jude.data['forecast'])

    @patch('sales.views.timezone.localdate', return_value=date(2025, 8, 10))
    def test_company_scope_aggregates_each_transaction_once(self, clock):
        response = self.client.get('/api/sales-predictions/?scope=all')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['scope']['type'], 'all')
        self.assertEqual(response.data['history'][0]['total_sales'], 2)
        self.assertEqual(response.data['history'][0]['total_contract_price'], '300000.00')

    def test_invalid_subdivision_is_rejected(self):
        response = self.client.get('/api/sales-predictions/?subdivision_id=999999')
        self.assertEqual(response.status_code, 400)
        self.assertIn('subdivision_id', response.data)

    @patch('sales.views.timezone.localdate', return_value=date(2025, 3, 10))
    def test_insufficient_subdivision_history_never_falls_back_to_company(self, clock):
        response = self.client.get(f'/api/sales-predictions/?subdivision_id={self.cotta.pk}')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['forecast'], [])
        self.assertIn('6 completed monthly', response.data['data_limitation_message'])
