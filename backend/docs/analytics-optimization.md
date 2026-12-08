# CityFavor analytics cleanup and performance report

Date: 2026-11-04. Local changes only; nothing committed, pushed or deployed.

## Diagnosis

The sales prediction GET fitted 100-tree Random Forests once per historical
holdout month, plus five forecast fields, on every request. At 60 months this
meant 59 fits (5,900 trees). This synchronous CPU work can occupy a Gunicorn
worker past its heartbeat timeout. SystemExit while fitting is consistent with
Gunicorn aborting the worker. The SIGKILL message's "Perhaps out of memory?"
suffix is not conclusive: timeout escalation can also force-kill a worker.
Actual worker count, timeout configuration, Linux OOM events and Render resource
graphs were unavailable. Timeout is plausible; an additional OOM is unconfirmed.
See [Gunicorn settings](https://gunicorn.org/reference/settings/) and
[FAQ](https://gunicorn.org/faq/).

Other observed costs and redundancy:

- React Strict Mode replays effects in development. Cleanup guards ignored old
  responses but did not prevent duplicate HTTP requests. Existing minute,
  focus, visibility and mutation refresh events remain supported.
- Reservation Analytics fetched blueprints (potentially large payloads) just
  to restrict choices to the selected blueprint. It offered no All Subdivisions
  comparison. Agent filter metadata fetched full subdivision payloads even
  though only IDs and names are needed.
- Reservation and agent summaries each performed one avoidable database query.
- Zone feature extraction transferred every matching request to Python to
  count it. Mature-outcome labeling repeatedly scanned request timestamps.
- Agent pipeline calculation transferred historical reservations to Python;
  the database now returns counts grouped by agent.
- The agent pipeline had an independent request but its rendering depended on
  the main analytics request finishing successfully.
- The main dashboard already used React.lazy/Suspense and mounted only its
  active tab. This was preserved and covered by a regression test.

Render cold starts, remote PostgreSQL latency and browser rendering time were
not measured. SQLite test timings below exclude those production factors.

## UI changes and preserved functionality

Sales: retain all KPIs and financial calculations, Random Forest forecast,
actual-versus-forecast chart, monthly/yearly data. Group trends together with a
responsive layout. Keep validation values/count visible; place verbose forecast
explanations in a native disclosure. Memoize the forecast component and its chart
rows. Add an explicit forecast retry. Remove the transaction table only from
AnalyticsDashboard's invocation: dedicated SalesTransactions routes already
exist for all four sales-viewing roles. The reusable table prop remains intact.

Reservations: keep seven KPIs, monthly/status charts and Top Reserved Lots.
Remove the redundant conversion visualization; its counts remain in the KPI.
Use compact subdivision metadata without fetching blueprints. All Subdivisions
compares subdivisions; a selected subdivision charts the existing top-ten block
aggregate. The UI explicitly labels this as top ten, not a complete inventory.
Date, year, subdivision, block and status filters remain; reset now deliberately
returns to All Subdivisions as requested. No zone breakdown is invented.

Zone Demand: keep Front/Central/Rear classification and scoring unchanged.
Remove the duplicate large preliminary bar illustration. Keep the mode/readiness
explanation, one Demand by Zone chart, and its detailed Zone Demand Summary in
an expandable table in the same panel. Retain ranks, descriptions, expected lots,
available/scored counts and unassigned information; add an Unscored Lots KPI.
Clearly label estimated scores/likelihoods as estimates, not verified demand.
Add a subdivision-filter retry. Model-update functionality remains intact.

Agents: group both existing reservation/sales-count and conversion-rate charts
under Agent Sales Conversion Performance. Keep their original datasets and
top-ten selection rules. Remove only Agent Commission Performance's chart;
commission columns, sorting, API fields, calculations and other pages remain.
Retain top-agent summary, sales ranking, monthly series and pipeline forecast.
Render the pipeline independently of main analytics success/loading.

Nonessential chart animations were disabled in the touched analytics views.
Green styling and responsive grids are retained; no new dependencies added.

## Backend and cache correctness

Random Forest still uses 100 trees, depth 6, seed 42, three lags, one job and
all preceding training months. Fitted models are released after each prediction.
A bounded LRU caches 256 scalar prediction results by complete input sequence.
A lock serializes model misses within a process to avoid concurrent duplicate
training. Every GET still reads the authorized current monthly aggregates.
Sales edits, inserts, deletes, commissions, role scope or completed-month changes
reuse a result only if the actual prediction inputs remain equal. Consequently,
worker-local caches do not require synchronized invalidation events: each worker
keys its own results from freshly queried inputs. They do not provide shared
cross-worker reuse and are lost on restart or free-instance sleep.

**Methodological change:** evaluate at most the latest 12 holdout months, using
the full expanding training prefix for each. Histories of at most 18 months
retain every original validation point. Longer histories have different
MAE/RMSE/MAPE evaluation windows. The existing limitation message explains this,
and validation_points reports the actual count. No target/future values enter
training. This caps a cold GET at 17 fits; it does not reduce forecast training
history or change RF parameters. No API keys were removed or renamed.

Reservation total counts now reuse the status aggregation, including unknown
statuses in the total exactly as before. Agent sales count/sum share an aggregate.
Zone recent-request counts use SQL GROUP BY; outcome labels use sorted timestamps
and binary search with the same open-start/closed-end 30-day interval. Agent
pipeline historical positive/sample counts use SQL grouping; the own-agent
five-outcome threshold, pooled fallback, unresolved exclusions, direct/legacy
links, rounding, commissions and probabilities are preserved.

Frontend useAnalyticsGet shares only unsettled requests within a component and
refresh generation. Keys include current access token, URL and request options.
Settled successes/failures are removed. Filters, refreshes and retries remain
fresh; existing effect guards ignore stale responses. Sales retains its own
equivalent role/user/refresh-scoped request reuse. No persistent browser cache
or cross-user response sharing was introduced.

## Measurements

Run `python docs/benchmark_sales_predictions.py` from the backend. It supplies
60 synthetic monthly aggregates and never queries the application database.

| Computation | Seconds | Fits | Holdouts | Contract-price forecast |
|---|---:|---:|---:|---:|
| Full validation, cold | 11.6175 | 59 | 54 | 174784.44 |
| Latest-year validation, cold | 3.2836 | 17 | 12 | 174784.44 |
| Latest-year validation, warm | 0.0016 | 0 | 12 | 174784.44 |

The script asserts equality of the entire forecast list, including quantity
and all three commissions. Full-history MAE/RMSE/MAPE: 5983.17 / 14531.20 / 4.74%.
Latest-year metrics: 761.43 / 1244.11 / 0.51%. These evaluate different months;
the lower errors must not be presented as improved model accuracy.

Windows working set: 161.71 MiB after imports; 163.59 MiB after full validation;
163.65 MiB after bounded validation; peak 163.66 MiB. This small synthetic case
does not reproduce OOM, and bounding validation chiefly reduces CPU work.
Windows working set is not a measurement of Render's Linux memory footprint.

API benchmark fixture: isolated in-memory SQLite, 8 agents, 2 subdivisions,
40 lots, 1,200 reservations and 120 sales over 24 months. Each endpoint is
called three times; warm figures are the median of calls two and three.
The baseline here was captured after the first sales RF optimization in this
conversation but before this broader cleanup. The separate full-versus-bounded
benchmark above supplies the original RF comparison.

| API | Baseline warm ms | Final warm ms | Baseline → final queries |
|---|---:|---:|---|
| sales-analytics | 6.4 | 3.6 | 2 → 2 |
| analytics/reservations | 47.7 | 28.6 | 7 → 6 |
| analytics/top-performing-agents | 25.9 | 18.8 | 7 → 6 |
| analytics/agent-sales-pipeline-forecast | 60.1 | 75.3 | 2 → 2 |
| analytics/lot-demand | 13.7 | 20.3 | 9 → 9 |
| sales-predictions | 5.0 | 4.8 | 1 → 1 |

These short timings vary with local load. No latency improvement is claimed for
pipeline or zone demand: their changes reduce Python data transfer/scanning.
Pipeline grouping can trade database work for reduced Python memory. Final cold
prediction API took 4.3672 seconds; its warm result still runs one aggregate query.
The existing zone GET records daily observations: first-call query count was 11,
then 9. That business behavior was preserved and exercised only in the test DB.

## Tests and verification limits

- 44 relevant Django tests pass: sales, accounts.test_analytics_audit,
  accounts.test_analytics_performance, accounts.test_predictions and
  accounts.test_location_demand, using backend.test_settings and DEBUG=True.
  All ORM writes and test-database creation/destruction were restricted to
  SQLite :memory:. No live PostgreSQL tests or live zone/training calls made.
- React production build passes (CI=true). Node fs.F_OK deprecation and old
  Browserslist-data notices are informational; dependencies were not changed.
- React suite: 47 pass, 1 fails (16 suites: 15 pass, 1 fails). The failure is the
  existing SalesModelComparison.test.jsx mobile/tablet/desktop tick-label test:
  JSDOM has zero rendered tick text nodes. Re-running with the original component
  extracted from Git HEAD reproduces the same failure (its other two tests pass).
  The test was not deleted, skipped or weakened. Browser chart-label verification
  remains necessary; this report does not assert that labels render correctly.
- New tests cover active-tab-only mounting, omission of the duplicate sales table,
  in-flight Strict Mode reuse, stale-filter responses, settled-result refresh,
  independent pipeline rendering, chart regrouping, commission chart-only removal,
  all-subdivision filtering/reset, changed sales inputs, holdout bounds and exact
  demand-label interval boundaries. Pipeline threshold/pooling/duplicate-sale
  handling also has explicit regression coverage.
- ESLint was run on changed runtime and test JavaScript files. Raw createRoot
  tests explicitly disable only testing-library/no-unnecessary-act: that rule
  misidentifies their render calls, while raw React requires act. No application
  lint rule was disabled. Final targeted ESLint check passes (exit code 0).
- `git diff --check` passes. No changes to .env, models, migrations, permission
  checks, authentication, reservation/sales mutation workflows or dependencies.
- No browser-control tool or installed browser-test harness was available.
  React DOM tests cover tab/filter/loading behavior, not visual screenshots or
  real browser console errors. Render/Vercel cold starts and production resource
  limits remain unverified. No production-stability guarantee is made.

## Modified source and verification files

Backend (paths relative to backend):

- sales/views.py; sales/tests.py
- accounts/views.py; accounts/demand_prediction.py; accounts/pipeline_prediction.py
- accounts/test_predictions.py; accounts/test_analytics_performance.py
- docs/sales-performance.md; docs/benchmark_sales_predictions.py; this report

Frontend (paths relative to frontend/front/src):

- components/SalesDashboard.js; components/SalesDashboard.test.jsx
- components/SalesModelComparison.js; components/SalesAnalytics.css
- hooks/useAnalyticsGet.js; hooks/useAnalyticsGet.test.jsx
- pages/shared/AnalyticsDashboard.jsx; AnalyticsDashboard.css; AnalyticsDashboard.test.jsx
- pages/shared/ReservationAnalytics.jsx; ReservationAnalytics.test.jsx
- pages/shared/LotDemandPrediction.jsx; LotDemandPrediction.css
- pages/shared/TopPerformingAgentsAnalytics.jsx; TopPerformingAgentsAnalytics.css
- pages/shared/AnalyticsFlows.test.jsx

## Remaining production considerations

Caches reset on worker restart and are not shared between workers. Multiple
scientific-library workers can multiply baseline memory. Very long training
histories still enlarge individual fits; cold requests on a throttled free
instance may remain slow. Sales transaction payloads still contain full history
because existing role KPIs and trend calculations depend on it. Mature demand
observations and correlated legacy conversion attribution can still become
expensive as the database grows. No schema/index migration or paid cache added.

Before a user-approved deployment, review these local changes. After deployment,
check authenticated cold/warm monthly prediction HTTP 200s, all four tabs, filters
and error retries, Render worker logs and memory/CPU graphs. Compare WORKER
TIMEOUT timestamps against memory-limit events. Confirm actual worker count;
one worker avoids multiplying scientific-library memory on a small instance.
No Gunicorn timeout increase is included. Production deployment requires the
user's approval, as requested.
