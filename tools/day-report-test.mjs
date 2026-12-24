// Unit tests for the end-of-day report (src/day-report-rules.js), the
// per-day lost-sale reasons and how both survive a save.
// Run: node tools/day-report-test.mjs

import assert from 'node:assert/strict';
import { businessDayReport, dayReportTotals } from '../src/day-report-rules.js';
import { SPAZA_BUSINESS as SPAZA, KOTA_BUSINESS as KOTA } from '../src/business-config.js';
import { createLedger, countLostReason, closeDay, emptyCosts, toCents } from '../src/inventory.js';
import { createFoodLedger, closeFoodDay } from '../src/kitchen.js';
import { normaliseBusiness, normaliseFoodLedger } from '../src/save-format.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

function costs(over = {}) {
  return { ...emptyCosts(), ...over };
}

test('no closed day means no report', () => {
  assert.equal(businessDayReport(null), null);
});

test('report carries the booked figures, non-zero cost lines in order', () => {
  const r = businessDayReport({
    revenueCents: 50000, cogsCents: 30000, grossCents: 20000, expensesCents: 15500, netCents: 4500,
    costs: costs({ wagesCents: 10000, rentCents: 5000, maintenanceCents: 500 }),
    sales: 12, lostSales: 3, wasteCents: 800,
  });
  assert.equal(r.netCents, 4500);
  assert.deepEqual(r.costLines.map(c => c.key), ['wagesCents', 'rentCents', 'maintenanceCents']);
  assert.equal(r.maintenanceCents, 500);
  assert.equal(r.wasteCents, 800);
  assert.deepEqual(r.lost, []);
  assert.equal(r.unpaid, null);
});

test('lost sales by reason, most first, zero counts dropped', () => {
  const r = businessDayReport({ costs: costs(), lostBy: { impatient: 1, nothing: 4, too_dear: 0, walk_out: 1 } });
  assert.deepEqual(r.lost, [{ reason: 'nothing', n: 4 }, { reason: 'impatient', n: 1 }, { reason: 'walk_out', n: 1 }]);
});

test('unpaid shows only when something went unpaid', () => {
  const none = businessDayReport({ costs: costs(), unpaid: { billsCents: 0, owedCents: 0, wagesUnpaid: false } });
  assert.equal(none.unpaid, null);
  const some = businessDayReport({ costs: costs(), unpaid: { billsCents: 2000, owedCents: 6000, wagesUnpaid: true } });
  assert.deepEqual(some.unpaid, { billsCents: 2000, owedCents: 6000, wagesUnpaid: true });
});

test('totals add up every business', () => {
  const a = businessDayReport({ revenueCents: 100, expensesCents: 40, netCents: 10, sales: 2, lostSales: 1, costs: costs() });
  const b = businessDayReport({ revenueCents: 50, expensesCents: 70, netCents: -30, sales: 1, lostSales: 0, costs: costs() });
  assert.deepEqual(dayReportTotals([a, null, b]), { revenueCents: 150, expensesCents: 110, netCents: -20, sales: 3, lostSales: 1 });
});

test('lost reasons count on today and move to yesterday at the close', () => {
  const b = createLedger(SPAZA);
  countLostReason(b, 'nothing');
  countLostReason(b, 'nothing');
  countLostReason(b, 'impatient');
  assert.deepEqual(b.today.lostBy, { nothing: 2, impatient: 1 });
  b.today.unpaid = { billsCents: 500, owedCents: 500, wagesUnpaid: false };
  closeDay(b, costs({ rentCents: toCents(20) }), { day: 1, keep: 30 });
  assert.deepEqual(b.yesterday.lostBy, { nothing: 2, impatient: 1 });
  assert.deepEqual(b.yesterday.unpaid, { billsCents: 500, owedCents: 500, wagesUnpaid: false });
  assert.equal(b.today.lostBy, undefined, 'a fresh day starts with no lost sales');

  const L = createFoodLedger(KOTA);
  countLostReason(L, 'out_of_stock');
  closeFoodDay(L, costs(), { day: 1, keep: 30 });
  assert.deepEqual(L.yesterday.lostBy, { out_of_stock: 1 });
});

test('a save keeps known reasons and the unpaid note, drops junk', () => {
  const b = createLedger(SPAZA);
  b.today.lostBy = { nothing: 2, bogus: 5, impatient: -1 };
  b.yesterday = { ...b.today, costs: costs(), expensesCents: 0, grossCents: 0, netCents: 0,
    lostBy: { walk_out: 3 }, unpaid: { billsCents: 900, owedCents: 'x', wagesUnpaid: 1 } };
  const n = normaliseBusiness(SPAZA, JSON.parse(JSON.stringify(b)));
  assert.deepEqual(n.today.lostBy, { nothing: 2 });
  assert.deepEqual(n.yesterday.lostBy, { walk_out: 3 });
  assert.deepEqual(n.yesterday.unpaid, { billsCents: 900, owedCents: 0, wagesUnpaid: false });

  const L = createFoodLedger(KOTA);
  L.today.lostBy = { budget: 1, nothing: 2 };
  const m = normaliseFoodLedger(KOTA, 'kota_takeaway', JSON.parse(JSON.stringify(L)));
  assert.deepEqual(m.today.lostBy, { budget: 1 });
});

console.log(`\n${passed} passed`);
