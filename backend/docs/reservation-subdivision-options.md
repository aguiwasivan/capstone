# Reservation Analytics subdivision selection

Read-only investigation, 2026-11-04: the configured database contains one map
blueprint, COTTA (published), and nine Subdivision rows. COTTA is therefore the
only current map option for admins and other roles. The other subdivision names
are Greenfield Estates, Maple Grove Village, Phase 1, Phase 1 Subdivision,
RGR SUBDIVISION, Riverbend Residences, Southridge Heights and ST. JUDE.
The audit ran SELECTs inside a PostgreSQL READ ONLY transaction. No records changed.

InteractiveBlueprint calls GET blueprints/ and lists the returned blueprints.
Admins see every status; other roles see published only. Its lot-status filter
does not restrict subdivision options. Reservation Analytics had instead loaded
every row from GET subdivisions/?compact=true after the broader cleanup.
An old migration (0006_subdivision.py) seeds several of those extra names;
the current React dropdown contains no hardcoded names. Subdivision.name is
unique and there is no active/inactive field. Unmatched records should not be
assumed invalid or safe to delete. Blueprint titles themselves need not be unique.

The existing publication sync associates Blueprint.title with Subdivision.name,
using "Subdivision Blueprint" for blank titles, rather than a foreign key.
Reservations and sales relate through Lot.subdivision, so removing or rewriting
those records would risk historical data. No such changes are needed.

The root cause and proposed fix were reported before edits. The implemented
opt-in GET subdivisions/?compact=true&map_selectable=true returns existing
subdivision IDs/names matching all role-visible map blueprint titles, including
the existing blank-title fallback. It does not create subdivisions or filter
on lots, availability, reservations, or sales. Duplicate blueprint titles cannot
duplicate an existing subdivision option. A shared map_visible_blueprints helper
keeps the blueprint list and option filter's visibility rule identical.
The normal compact endpoint and all other callers remain unchanged.

Both Reservation Analytics selectors use the filtered metadata endpoint. A
selection that disappears on refresh falls back to All Subdivisions, retaining
other filters. All Subdivisions still omits subdivision_id from the analytics
request and includes historical/unmapped subdivisions. Historical IDs remain
valid for direct analytics API filtering. The UI explains this distinction.
Existing request deduplication, stale-response guards and active-tab loading stay.

Tests use backend.test_settings's isolated in-memory SQLite database. Coverage
includes admin/non-admin map visibility, zero-lot eligibility, duplicate map
titles, blank-title matching without record creation, unchanged compact API,
historical reservation conversions and sales totals. Frontend coverage checks
both selectors, All Subdivisions, block breakdowns, reset, request reuse and
active-tab mounting. The production build and changed-file ESLint are also run.

Files changed for this fix: accounts/views.py, accounts/test_subdivision_options.py,
frontend/front/src/pages/shared/ReservationAnalytics.jsx and its test, and this
report. No models, migrations, map editing behavior, records, calculations,
authentication, environment settings, commits, pushes or deployments changed.

Limitation: title-to-name matching is the existing relationship and remains
case-sensitive. A blueprint with no matching Subdivision row cannot supply an
analytics ID; this fix deliberately does not fabricate one or change the schema.
