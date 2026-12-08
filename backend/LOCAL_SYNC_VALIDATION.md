# Local reservation synchronization validation

Scope: local development only. No deployed website source/configuration was changed, no push/deployment was performed, and no application records were written during diagnostics. Test writes used Django's isolated in-memory SQLite database via backend.test_settings. No shared-database migrations were run.

## Changes

- accounts/views.py: eagerly load lot subdivisions; reservation lists eagerly load nested subdivisions, assigned agents, and approved reservations. Existing endpoint paths, payload fields, scope filters, and write business rules are unchanged.
- mobile/src/lib/sync.ts: independent inventory/reservation/notification refresh groups, one flight per group, partial publication, retry backoff, session disposal, and post-write confirmation that rejects pre-write responses.
- mobile/src/state/Portal.tsx: integrate grouped refreshes and existing foreground/write triggers. Inventory polling has a 15-second minimum delay after completion; secondary groups have 60 seconds. A 15-second active-only scheduler checks due groups; failures back off 30/60/120 seconds. Manual/foreground refresh bypasses the retry delay and joins pending reads.
- accounts/management/commands/audit_lot_sync.py: optional aggregate-only audit protected by a PostgreSQL READ ONLY transaction and statement timeout. It never repairs records.
- accounts/test_reservation_sync.py and mobile/tests/sync.test.cjs: query budgets, identity/status propagation, permissions, isolated two-way API contracts, secondary failures, backoff, and stale-response regression coverage.

The website Interactive Blueprint already polls every 60 seconds when visible and refreshes on focus and local write notifications. Its editor suspends automatic replacement while editing. No website source modification was necessary for this approved phase.

## Read-only measurements

Same list row counts and JSON sizes as the earlier diagnostic:

| List | Before queries / time | After queries / time | Rows | JSON bytes |
| --- | --- | --- | --- | --- |
| Lots | 127 / 15.93 s | 2 / 11.037 s | 178 | 1,546,953 |
| Reservations (staff scope) | 595 / 63.02 s | 2 / 7.693 s | 124 | 982,755 |

After measurements invoked GET views using in-memory forced authentication inside a PostgreSQL READ ONLY transaction. Times include serialization/rendering but exclude network transfer to Android and connection establishment. These are separate observations, not a controlled benchmark; remote DB latency and large inline photos still contribute. No live login or write endpoint was called.

Aggregate correspondence audit:

- 73 unique blueprint/inventory matches; zero status disagreements among them.
- 21 ambiguous map identities; zero ambiguous inventory identities.
- 17 published numeric identities missing inventory matches.
- 82 nonnumeric map records.

These counts are not a repair instruction. Ambiguity can represent legacy data; inventory may be created lazily by existing paths. No record identifiers or personal information were printed. Existing conservative matching/reservation safeguards remain unchanged.

## Limitations and local startup

- The local mobile helper uses --noreload and was restarted after verifying its process identity, as described below. Reload Expo on the phone to use updated mobile source.
- The deployed backend's version, database/schema configuration, and deployed website API URL remain unverified. Deployment/configuration changes require separate approval. Local code does not update the hosted backend.
- Polling gives eventual consistency while online and active, not instantaneous or background synchronization. Network errors retain previously confirmed data with an error state; failed preflight reads prevent writes.
- Lot and blueprint identity linkage still uses existing title/block/number correspondence. No new persistent identifier mapping, data repair, status values, or migrations were added.
- Mobile general Sold editing and reservation concurrency hardening remain excluded.
- Large photo payloads and synchronous blueprint storage URL calls remain unchanged to preserve API contracts and approved scope.
- No physical-device end-to-end write test was performed against client data.

## Completed verification

- Mobile: typecheck and lint passed; 22 mocked tests passed.
- Django: 11 synchronization/query-count and Blueprint correction tests passed using backend.test_settings (isolated in-memory SQLite).
- Website: 6 existing InteractiveBlueprint/BlueprintEditor mocked tests passed; website source was not modified.
- Read-only Supabase identity audit and optimized read timings completed as recorded above.

Two local port-8001 listeners were verified to be duplicate scripts/dev_backend.py helpers with the same --host argument. They were replaced with one local helper to activate the approved changes. The existing local website server and deployed website were not restarted. Original diagnostic logs were retained; the restarted helper writes .expo/mobile-api.sync.stdout.log and .expo/mobile-api.sync.stderr.log.

Local startup follow-up: the restarted helper initially returned HTTP 301 because SECURE_SSL_REDIRECT was inherited from production-style settings. mobile/scripts/dev_backend.py now overrides SECURE_SSL_REDIRECT=False only in its local HTTP development process, alongside its existing in-memory ALLOWED_HOSTS override. backend/settings.py and production configuration remain unchanged.

Final local connectivity check: GET /api/login/ returned expected HTTP 405 in 0.156 seconds; unauthenticated GET /api/profile/ returned expected HTTP 401 without an HTTPS redirect. No credentials or live write requests were used. The current local helper was successfully started with the local-only override.

## Blueprint-only mobile catalog (latest approved scope)

This section supersedes the earlier inventory-pair description. The property catalog now reads only GET /api/blueprints/. It no longer fetches GET /api/lots/ or appends standalone canonical inventory records.

Membership is determined by Blueprint UUID and the existing BlueprintLot.blueprint foreign key in the nested API response. A row is accepted only when its parent UUID equals the containing Blueprint UUID. Missing/mismatched associations are excluded. Repeated UUIDs are deduplicated. No hardcoded names/numbers or inferred inventory joins determine membership. Blueprint titles are display labels; the existing title/block/number ambiguity check remains solely a reservation safety safeguard.

Visibility follows existing Django rules: non-admin users see published Blueprints; admins may also see unpublished Blueprints returned by their authorized API. Unpublished members cannot be offered for client reservation. Existing open_space annotations remain excluded. Subdivision selectors derive from visible property rows, so empty Blueprints contribute no catalog subdivision entry.

Statuses come directly from BlueprintLot.status, including reserved and sold; the former more-restrictive inventory merge is removed. Reservation submissions use the BlueprintLot UUID through the existing validated endpoint. That backend's legacy canonical-inventory reconciliation and transaction-history precedence remain unchanged. No new relationship, database record, migration, role, or reservation rule was introduced.

Successful refreshes replace the catalog, reflecting additions, removals, publication changes, and status changes. Failed refreshes retain the last confirmed snapshot with an error and original timestamp. Existing single-flight guards, backoff, foreground refresh, independent history/notification loading, and stale post-write response protection remain in place. Reservation history is retained as returned by existing permission-filtered endpoints; catalog filtering does not erase historical reservations.

Performance: removes one inventory HTTP request, its two backend queries, and the previously measured 1,546,953-byte standalone lot payload from every inventory refresh. Based on prior sizes, catalog payload falls from approximately 2.12 MB to 0.57 MB (about 73% less). This is a payload comparison from earlier measurements, not a new device timing benchmark. Blueprint serialization/storage URL costs and reservation history payloads remain unchanged.

Files modified in this follow-up:
- mobile/src/lib/properties.ts
- mobile/src/lib/sync.ts
- mobile/src/lib/types.ts
- mobile/src/state/Portal.tsx
- mobile/tests/portal.test.cjs
- mobile/tests/sync.test.cjs
- backend/accounts/test_reservation_sync.py
- backend/LOCAL_SYNC_VALIDATION.md

Validation: mobile typecheck and lint passed without warnings; all 26 mocked tests passed. All 14 isolated Django synchronization/Blueprint correction tests passed with backend.test_settings. Coverage includes real nested foreign-key serialization, non-admin visibility, admin draft access, rejection of client draft reservations, UUID-based mobile reservation/approval propagation, duplicate request rejection, exact statuses, mismatched/missing parent exclusion, duplicate UUID responses, and membership additions/removals. No live database write test or production configuration change occurred.

Remaining limitations: the legacy integer inventory model still lacks a direct BlueprintLot foreign key. Membership is reliable for BlueprintLot records; canonical inventory reconciliation on actual reservation writes still uses the existing backend rules and natural keys. Existing ambiguous identities are not repaired and remain guarded. Deployed backend/database parity and physical-device two-way writes are not verified. No deployed website files, schema, or live records were modified. General mobile Sold editing and reservation concurrency changes remain excluded.

Latest refresh interval update: all mobile data groups and the active-app scheduler now use a shared 45,000 ms interval. Successful refresh eligibility is measured from request start to avoid an extra scheduler tick solely from response duration. The status label now says every 45s. Manual/foreground/post-write refreshes and network-failure backoff remain available; overlapping requests are still deduplicated. Website polling and API request timeouts are unchanged.
