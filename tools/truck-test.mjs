// Delivery truck rules: when a truck sets off, parks and leaves, where it
// is on the road, parking slots, and when an order shows as on the way.
// Run: node tools/truck-test.mjs

import assert from 'node:assert/strict';
import { PROCUREMENT } from '../src/procurement-config.js';
import { truckTimes, onTheWayFrom, assignSlots, truckPose, trucksAt } from '../src/truck-rules.js';

const C = PROCUREMENT.trucks;
const STOP = C.stops.spaza_shop;
const TRAVEL = C.approachTiles / C.tilesPerHour;
let passed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push(`  ok   ${name}`); }
  catch (e) { results.push(`  FAIL ${name}\n       ${e.message}`); }
}
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

test('a truck sets off one drive before its stop, unloads, then drives off', () => {
  const T = truckTimes(10, null, C);
  near(T.depart, 10 - TRAVEL, 'depart');
  near(T.arrive, 10, 'arrive');
  near(T.leave, 10 + C.unloadHours, 'leave');
  near(T.gone, 10 + C.unloadHours + TRAVEL, 'gone');
});

test('never sets off before the order was placed', () => {
  near(truckTimes(10, 9, C).depart, 9, 'starts when ordered');
  const d = { id: 1, businessId: 'spaza_shop', stopT: 10, placedT: 9 };
  assert.equal(truckPose(d, 0, 8.99, STOP, C), null, 'not before the order');
  const p = truckPose(d, 0, 9, STOP, C);
  assert.ok(p && p.x > STOP.x - C.approachTiles, 'it appears part of the way along');
  assert.equal(p.alpha, 0, 'and fades in');
});

test('on the way from the moment the truck sets off, or the window if earlier', () => {
  near(onTheWayFrom(14, 6, 12, C), Math.min(12, 14 - TRAVEL), 'later stop in the window');
  near(onTheWayFrom(12, 11.5, 12, C), 11.5, 'ordered late: sets off at once');
  near(onTheWayFrom(12, null, 12, C), 12 - TRAVEL, 'first stop of the window');
});

test('parks at the business exactly at the stop time and stays while unloading', () => {
  const d = { id: 1, businessId: 'spaza_shop', stopT: 10, placedT: null };
  const before = truckPose(d, 0, 9.999, STOP, C);
  assert.equal(before.phase, 'arriving');
  assert.ok(Math.hypot(before.x - STOP.x, before.y - STOP.y) < 0.01, 'all but there just before');
  for (const t of [10, 10.5, 10 + C.unloadHours - 0.01]) {
    const p = truckPose(d, 0, t, STOP, C);
    assert.deepEqual([p.x, p.y, p.phase, p.alpha], [STOP.x, STOP.y, 'unloading', 1], `at ${t}`);
  }
});

test('drives in on the far lane, in +x, and leaves the same way', () => {
  const d = { id: 1, businessId: 'spaza_shop', stopT: 10, placedT: null };
  const a = truckPose(d, 0, 10 - TRAVEL / 2, STOP, C);
  assert.equal(a.y, STOP.laneY);
  assert.ok(a.x < STOP.x && a.facing === '+x' && a.alpha === 1);
  const l = truckPose(d, 0, 10 + C.unloadHours + TRAVEL / 2, STOP, C);
  assert.equal(l.y, STOP.laneY);
  assert.ok(l.x > STOP.x && l.facing === '+x' && l.phase === 'leaving');
  assert.equal(truckPose(d, 0, 10 + C.unloadHours + TRAVEL, STOP, C), null, 'gone at the end');
  let prev = -Infinity;
  for (let t = 10 - TRAVEL; t < 10 + C.unloadHours + TRAVEL; t += 0.1) {
    const p = truckPose(d, 0, t, STOP, C);
    if (!p) continue;
    assert.ok(p.x >= prev - 1e-9, `never reverses (t ${t})`);
    prev = p.x;
  }
});

test('trucks parked at once queue back along the road; a freed slot is reused', () => {
  const list = [
    { id: 1, businessId: 'spaza_shop', stopT: 10 },
    { id: 2, businessId: 'spaza_shop', stopT: 10.5 },
    { id: 3, businessId: 'spaza_shop', stopT: 10 + C.unloadHours + 0.1 },
    { id: 4, businessId: 'kota_takeaway', stopT: 10 },
  ];
  const s = assignSlots(list, C);
  assert.deepEqual([s.get(1), s.get(2), s.get(3), s.get(4)], [0, 1, 0, 0]);
  const p = truckPose({ ...list[1], placedT: null }, 1, 11, STOP, C);
  assert.equal(p.x, STOP.x - C.slotTiles);
});

test('only businesses with a truck stop get trucks', () => {
  const t = trucksAt([
    { id: 1, businessId: 'spaza_shop', stopT: 10, placedT: null },
    { id: 2, businessId: 'car_wash', stopT: 10, placedT: null },
  ], 10.2, C.stops, C);
  assert.deepEqual(t.map(x => x.id), [1]);
});

test('every playable business has a stop on a road lane next to its lane', () => {
  for (const id of ['spaza_shop', 'kota_takeaway', 'barber_shop']) {
    const s = C.stops[id];
    assert.ok(s && Math.abs(s.laneY - s.y) === 1, id);
  }
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} truck tests passed`);
if (passed !== results.length) process.exit(1);
