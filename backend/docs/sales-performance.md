# Sales prediction performance investigation (2026-11-04)

The synchronous prediction GET previously fitted N-6 validation forests plus
five forecast forests for N completed months. Each forest has 100 trees. A
60-month history therefore fitted 59 forests / 5,900 trees on every GET.
There was no prediction reuse. The dashboard refreshes every minute and on
focus/data-change events; React Strict Mode also replays its effect in development.
Analytics itself uses database aggregates and does not train models.

The supplied SystemExit during fit is consistent with Gunicorn aborting a
timed-out worker. SIGKILL's "Perhaps out of memory?" suffix is not proof of OOM:
Gunicorn can force-kill a timed-out worker. Neither the actual Render start
command nor full logs/resource graphs were available in the workspace. Check
for WORKER TIMEOUT and compare the timestamp against Render memory metrics to
distinguish timeout from an additional OOM event.
References: https://gunicorn.org/reference/settings/ and https://gunicorn.org/faq/.

## Changes

- Keep Random Forest's 100 trees, depth 6, seed 42, single job, three lags and
  full expanding training history. No model is retained after prediction.
- Bound validation to the latest 12 holdout months (at most 17 fits per cold GET).
  This deliberately changes MAE/RMSE/MAPE to recent-year evaluation for histories
  longer than 18 months. Each holdout still excludes its target and future data.
  The existing limitation message describes this window; validation_points is
  the actual count. Forecast values and response keys remain unchanged.
- Cache up to 256 scalar predictions, keyed by the entire input sequence. A
  process lock prevents simultaneous identical misses from training twice.
  Every GET still queries authorized monthly aggregates. Updates, inserts,
  deletes, status/scope changes and calendar rollover produce new inputs when
  they affect predictions. Unchanged aggregate values can safely reuse results.
  Old entries are bounded by LRU eviction; no database invalidation hooks needed.
- Dashboard shares in-flight requests within the same mounted scope and refresh
  generation. Cleanup guards still reject stale responses. A refresh, retry, or
  user/role change starts fresh requests. No persistent frontend response cache.

## Validation

All database tests use backend.test_settings's in-memory SQLite database;
existing application database records were neither read nor changed.
Run with DEBUG=True to avoid production HTTPS redirects in the test client:

    python manage.py test sales accounts.test_analytics_audit accounts.test_predictions --settings=backend.test_settings --noinput

Frontend: npm test -- --watchAll=false --runInBand SalesDashboard.test.jsx

Synthetic 60-month aggregate benchmark, Windows local environment, excludes
database/network and module import time:

| Workload | Seconds | Forest fits | Validation points |
|---|---:|---:|---:|
| Original full backtest | 15.4971 | 59 | 54 |
| Bounded, empty cache | 5.4349 | 17 | 12 |
| Bounded, warm cache | 0.0040 | 0 | 12 |

All three produced the same next-month contract-price prediction: 174784.44.
Tests cover real RF execution, deterministic output, input checks, past-only
validation, bounded validation, scope, calendar gaps, insufficient history,
cache reuse and changed database aggregates, analytics totals, Strict Mode
request reuse and explicit refresh behavior.

## Limits and deployment verification

Caches and locks are per worker and reset on process restart/free-instance
sleep. Different workers may train separately. Database aggregation and
response construction still run per GET. Very long histories still increase
each fit's training size and cache-key size. Native Python/scikit-learn memory
and CPU costs remain, and unrelated workers also consume instance memory.
No timeout or deployment settings were changed. Local Windows measurements do
not guarantee Render timings or prove a memory ceiling; production validation
still requires deploying and checking authenticated cold/warm GETs, HTTP 200,
memory graphs and worker logs on the actual instance. Use one worker when
assessing free-instance memory rather than multiplying scientific-library
processes. No paid cache, worker service, schema change or data migration added.
