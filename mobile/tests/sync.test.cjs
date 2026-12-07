const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PortalSync } = require('../.test-build/sync.js');
const { buildProperties, canReserve } = require('../.test-build/properties.js');
const mapLot = { id: 'stable-uuid', blueprint: 'map', block_number: 'A', lot_number: '115', status: 'available' };
const blueprint = { id: 'map', title: 'Park', status: 'published', lots: [mapLot] };
const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return { promise, resolve, reject }; };
function fixture(override = {}, clock = () => 1000) {
  let state; const calls = [];
  const api = { request: async path => {
    calls.push(path);
    assert.notEqual(path, 'lots/', 'Unrelated inventory must never be fetched');
    if (override[path]) return override[path]();
    return path === 'blueprints/' ? [blueprint] : [];
  }};
  const engine = new PortalSync(api, next => { state = next; }, clock);
  return { engine, calls, state: () => state };
}
test('blueprint lots publish before slow history and remain visible on secondary timeout', async () => {
  const slow = deferred(); const f = fixture({ 'reservation-requests/': () => slow.promise });
  const pending = f.engine.refresh(); await tick();
  assert.equal(f.state().data.properties[0].status, 'available');
  assert.equal(f.state().lastSync, 1000); assert.equal(f.state().refreshing, false);
  slow.reject(new Error('timeout')); await assert.rejects(pending, /timeout/);
  assert.equal(f.state().data.properties.length, 1); assert.match(f.state().error, /Reservations could not refresh/);
});
test('concurrent refreshes share one request per required endpoint', async () => {
  const slow = deferred(); const f = fixture({ 'blueprints/': () => slow.promise });
  const first = f.engine.refresh(), second = f.engine.refresh();
  slow.resolve([blueprint]); await Promise.all([first, second]);
  assert.deepEqual(f.calls.sort(), ['blueprints/', 'notifications/', 'property-trippings/', 'reservation-requests/']);
});
test('failed inventory preserves last confirmed list with error and shared flight', async () => {
  let fail = false; const slow = deferred(); const f = fixture({ 'blueprints/': () => fail ? slow.promise : [blueprint] });
  await f.engine.refresh(); fail = true;
  const first = f.engine.refresh(true, ['inventory']), second = f.engine.refresh(true, ['inventory']);
  slow.reject(new Error('offline'));
  await Promise.all([assert.rejects(first, /offline/), assert.rejects(second, /offline/)]);
  assert.equal(f.calls.filter(path => path === 'blueprints/').length, 2);
  assert.equal(f.state().data.properties.length, 1); assert.match(f.state().error, /Lot data could not refresh/);
  assert.equal(f.state().lastSync, 1000);
});
test('all groups refresh at 45 seconds, with failure backoff and no early requests', async () => {
  let now = 1000, fail = false;
  const f = fixture({ 'blueprints/': () => { if (fail) throw new Error('offline'); return [blueprint]; } }, () => now);
  await f.engine.refresh(); now += 44000; await f.engine.refresh(false);
  assert.equal(f.calls.length, 4);
  now += 1000; await f.engine.refresh(false);
  for (const path of ['blueprints/', 'reservation-requests/', 'notifications/', 'property-trippings/'])
    assert.equal(f.calls.filter(item => item === path).length, 2);
  fail = true; now += 45000; await assert.rejects(f.engine.refresh(false));
  now += 15000; await f.engine.refresh(false);
  assert.equal(f.calls.filter(path => path === 'blueprints/').length, 3);
  now += 15000; await assert.rejects(f.engine.refresh(false));
  assert.equal(f.calls.filter(path => path === 'blueprints/').length, 4);
  now += 30000; await f.engine.refresh(false);
  assert.equal(f.calls.filter(path => path === 'blueprints/').length, 4);
  fail = false; now += 30000; await f.engine.refresh(false);
  assert.equal(f.calls.filter(path => path === 'blueprints/').length, 5);
});
test('website status changes use exact blueprint status and the same reservation UUID', async () => {
  let status = 'available';
  const f = fixture({ 'blueprints/': () => [{ ...blueprint, lots: [{ ...mapLot, status }] }] });
  for (status of ['available', 'reserved', 'sold', 'available']) {
    await f.engine.refresh(true, ['inventory']);
    const row = f.state().data.properties[0];
    assert.equal(row.status, status); assert.equal(row.key, 'map-stable-uuid'); assert.equal(row.reservationId, mapLot.id);
  }
});
test('stopped sessions cannot publish old responses', async () => {
  const slow = deferred(); const f = fixture({ 'blueprints/': () => slow.promise });
  const pending = f.engine.refresh(); await tick(); f.engine.stop(); const previous = f.state();
  slow.resolve([blueprint]); await assert.rejects(pending, /Session changed/); assert.equal(f.state(), previous);
});
test('reservation preflight waits only for blueprint inventory', async () => {
  const slow = deferred(); const f = fixture({ 'reservation-requests/': () => slow.promise });
  const background = f.engine.refresh(); const snapshot = await f.engine.refresh(true, ['inventory']);
  assert.equal(snapshot.properties[0].reservationId, mapLot.id); slow.resolve([]); await background;
});
test('pre-write inventory cannot confirm a write and confirmations share a fresh read', async () => {
  const before = deferred(), after = deferred(); let count = 0;
  const f = fixture({ 'blueprints/': () => (++count === 1 ? before.promise : after.promise) });
  const oldRefresh = f.engine.refresh(); await tick();
  const confirmation = f.engine.refreshAfterWrite(), duplicate = f.engine.refreshAfterWrite();
  const preflight = f.engine.refresh(true, ['inventory']); before.resolve([blueprint]); await tick();
  assert.equal(f.state().data.properties.length, 0); assert.match(f.state().error, /awaiting server confirmation/);
  after.resolve([{ ...blueprint, lots: [{ ...mapLot, status: 'reserved' }] }]);
  await Promise.all([oldRefresh, confirmation, duplicate, preflight]);
  assert.equal(count, 2); assert.equal(f.state().data.properties[0].status, 'reserved'); assert.equal(f.state().error, '');
});
test('a later write invalidates secondary confirmation already in progress', async () => {
  const old = deferred(), current = deferred(); let count = 0;
  const f = fixture({ 'reservation-requests/': () => (++count === 1 ? old.promise : current.promise) });
  const first = f.engine.refreshAfterWrite(); await tick(); const second = f.engine.refreshAfterWrite();
  old.resolve([{ id: 1, status: 'pending' }]); await tick(); assert.equal(f.state().data.reservations.length, 0);
  current.resolve([{ id: 1, status: 'approved' }]); await Promise.all([first, second]);
  assert.equal(count, 2); assert.equal(f.state().data.reservations[0].status, 'approved');
});
test('foreign-key membership excludes unrelated and malformed parent associations', () => {
  const other = { ...blueprint, id: 'other-map', title: 'Other', lots: [] };
  const rows = buildProperties([blueprint, other, { ...blueprint, id: 'wrong-parent' }]);
  assert.equal(rows.length, 1);
  assert.equal(buildProperties([{ ...blueprint, lots: [{ ...mapLot, blueprint: 'other-map' }] }]).length, 0);
  assert.equal(buildProperties([{ ...blueprint, lots: [{ ...mapLot, blueprint: undefined }] }]).length, 0);
  assert.equal(buildProperties([]).length, 0);
});
test('duplicate responses do not duplicate lots; reserved and sold members remain visible', () => {
  const sold = { ...mapLot, id: 'sold-uuid', lot_number: '107', status: 'sold' };
  const rows = buildProperties([{ ...blueprint, lots: [{ ...mapLot, status: 'reserved' }, sold, sold] }]);
  assert.equal(rows.length, 2); assert.deepEqual(new Set(rows.map(row => row.status)), new Set(['reserved', 'sold']));
  assert.ok(rows.every(row => !canReserve('client', row)));
});
test('successful synchronization adds and removes members and removes empty subdivisions', async () => {
  let maps = [blueprint]; const f = fixture({ 'blueprints/': () => maps });
  await f.engine.refresh(); assert.equal(f.state().data.properties.length, 1);
  maps = [{ ...blueprint, lots: [mapLot, { ...mapLot, id: 'new-uuid', lot_number: '107' }] }];
  await f.engine.refresh(); assert.equal(f.state().data.properties.length, 2);
  maps = [{ ...blueprint, lots: [] }]; await f.engine.refresh(); assert.equal(f.state().data.properties.length, 0);
  maps = []; await f.engine.refresh(); assert.equal(f.state().data.properties.length, 0);
});

test('all roles see published blueprint members only', () => {
  const draft = { ...blueprint, status: 'draft' };
  for (const role of ['client', 'agent', 'manager', 'broker', 'admin']) assert.equal(buildProperties([draft], role).length, 0);
});


test('on-demand groups do not load unrelated endpoints and post-write refresh stays scoped', async () => {
  const f = fixture();
  await f.engine.refresh(false, ['inventory']);
  assert.deepEqual(f.calls, ['blueprints/']);
  assert.deepEqual(f.state().loaded, ['inventory']);
  await f.engine.refresh(false, ['inventory']);
  assert.deepEqual(f.calls, ['blueprints/']);
  await f.engine.refreshAfterWrite(['inventory']);
  assert.deepEqual(f.calls, ['blueprints/', 'blueprints/']);
  await f.engine.refresh(false, ['reservations']);
  assert.equal(f.calls.at(-1), 'reservation-requests/');
  assert.ok(f.state().loaded.includes('reservations'));
  assert.ok(!f.calls.includes('notifications/'));
});
test('group loading and errors are exposed without discarding previously loaded data', async () => {
  let fail = false; const delayed = deferred();
  const f = fixture({ 'reservation-requests/': () => fail ? Promise.reject(new Error('offline')) : delayed.promise });
  const pending = f.engine.refresh(true, ['reservations']);
  assert.ok(f.state().loading.includes('reservations'));
  delayed.resolve([{ id: 1 }]); await pending;
  assert.ok(f.state().loaded.includes('reservations'));
  fail = true; await assert.rejects(f.engine.refresh(true, ['reservations']), /offline/);
  assert.equal(f.state().data.reservations[0].id, 1);
  assert.match(f.state().groupErrors.reservations, /offline/);
  assert.ok(!f.state().loading.includes('reservations'));
});
