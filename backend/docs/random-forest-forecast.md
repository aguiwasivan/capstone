# Random Forest sales forecasting

Both `GET /api/sales-predictions/` and `POST /api/sales/forecast/` use scikit-learn's `RandomForestRegressor` instead of Damped Holt.

- Features: the three preceding monthly values, ordered oldest to newest.
- Target: the following month's value.
- Configuration: 100 trees, maximum depth 6, random seed 42, one worker.
- Minimum history: six consecutive monthly observations (three training examples). Histories shorter than 12 months carry a limited-data notice in prediction analytics; six months is an implementation minimum, not evidence of accuracy.
- Validation: expanding chronological training windows; each validation target is withheld from training. MAE, RMSE, zero-aware MAPE, and WAPE are calculated from these forecasts and compared with a naive last-value baseline. MAPE excludes zero actuals and is not an accuracy score. At six months there are no validation points yet, so error metrics remain null.
- Database history: missing months remain null chart gaps and are never presented as actual zero sales. The model uses only the latest consecutive run of observed completed months so gaps cannot silently collapse time. An absent current month is also unknown, not zero. Forecasts always begin in the next calendar month.
- Uploaded history: duplicate or missing months, non-finite/negative amounts and malformed dates are rejected. Include explicit zero-sales months.
- Analytics predict contract value, transaction count and each commission series separately. Existing user-specific sales access remains enforced.

The response model key is `random_forest`; the label is `Random Forest`. The frontend chart and legends use the new key. Install `requirements.txt` when deploying, and restart the backend after installing the new dependency. No database migration is needed.

`GET /api/sales-predictions/?scope=all` forecasts the caller's authorized company-wide sales scope. `GET /api/sales-predictions/?subdivision_id=<id>` independently aggregates and trains on completed sales whose `SaleTransaction.lot.subdivision_id` matches the requested subdivision. Invalid IDs return HTTP 400; an under-populated subdivision returns its own actual history and an empty forecast rather than borrowing company-wide data.

Random forests average learned tree predictions and do not extrapolate linear growth in the way Holt's trend model does. Changing the model does not guarantee improved accuracy; inspect the chronological validation metrics.

The API returns a separate `model_comparison.backtest` payload with the holdout period, historical actual/predicted points, training record count, training date/period, and baseline result. These values are historical validation results and are not part of the six-month future forecast.

Reference: [scikit-learn RandomForestRegressor documentation](https://scikit-learn.org/stable/modules/generated/sklearn.ensemble.RandomForestRegressor.html).
