// Unit tests for the estimates shown before decisions (src/forecast.js).
// Run: node tools/forecast-test.mjs

import assert from 'node:assert/strict';
import {
  coverDays, averagePerDay, stockOutlook, orderOutlook, priceOutlook, hireOutlook, wearOutlook,
} from '../src/forecast.js';
import { SPAZA_BUSINESS, KOTA_BUSINESS, PRICING } from '../src/business-config.js';
import { createLedger, purchaseStock, restockAll, countInStock, toCents } from '../src/inventory.js';
import { normaliseBusiness } from '../src/save-format.js';
import { tradeWhileAway } from '../src/offline.js';
import { OFFLINE } from '../src/save-config.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

test('cash cover in whole days; none due means no limit', () => {
  assert.equal(coverDays(100000, 30000), 3);
  assert.equal(coverDays(29999, 30000), 0);
  assert.equal(coverDays(-500, 30000), 0);
  assert.equal(coverDays(100000, 0), null);
});

test('average a day over the days traded, counting part days', () => {
  assert.equal(averagePerDay(30, 3), 10);
  assert.equal(averagePerDay(15, 1.5), 10);
  assert.equal(averagePerDay(0, 5), 0);
  assert.equal(averagePerDay(10, 0), 0);
});

test('stock lasts units / rate; nothing sold means no estimate', () => {
  assert.equal(stockOutlook({ units: 20, ratePerDay: 4 }).daysLeft, 5);
  assert.equal(stockOutlook({ units: 20, ratePerDay: 0 }).daysLeft, null);
});

test('perishables: what will not sell before its batch expires may spoil (oldest first)', () => {
  // 4 a day. Batch A (6 units) expires at tonight's close with the whole day
  // ahead: 4 sell, 2 spoil. Batch B (10, 3 days) can sell 4*3 - 4 = 8: 2 spoil.
  const o = stockOutlook({ units: 16, ratePerDay: 4, batches: [{ qty: 10, daysLeft: 3 }, { qty: 6, daysLeft: 1 }], todayLeft: 1 });
  assert.equal(o.spoilUnits, 4);
  assert.equal(o.spoilInDays, 1);
  assert.equal(o.daysLeft, 3, 'only the 12 units that sell count towards days left');
  const fresh = stockOutlook({ units: 8, ratePerDay: 4, batches: [{ qty: 8, daysLeft: 4 }] });
  assert.equal(fresh.spoilUnits, 0);
  assert.equal(fresh.spoilInDays, null);
});

test('late in the day, less of tonight\'s batch can still sell', () => {
  const early = stockOutlook({ units: 4, ratePerDay: 4, batches: [{ qty: 4, daysLeft: 1 }], todayLeft: 1 });
  const late = stockOutlook({ units: 4, ratePerDay: 4, batches: [{ qty: 4, daysLeft: 1 }], todayLeft: 0.25 });
  assert.equal(early.spoilUnits, 0);
  assert.equal(late.spoilUnits, 3);
});

test('an order adds a fresh batch: too big an order of a perishable shows spoilage', () => {
  const small = orderOutlook({ units: 0, qty: 8, ratePerDay: 2, shelfLifeDays: 4 });
  const big = orderOutlook({ units: 0, qty: 20, ratePerDay: 2, shelfLifeDays: 4 });
  assert.equal(small.spoilUnits, 0);
  assert.equal(small.daysLeft, 4);
  assert.equal(big.spoilUnits, 12);
  assert.equal(big.daysLeft, 4);
  const dry = orderOutlook({ units: 0, qty: 100, ratePerDay: 2 });
  assert.equal(dry.spoilUnits, 0, 'non-perishables never spoil');
});

test('price outlook: at the market price everyone who wants it buys', () => {
  const def = SPAZA_BUSINESS;
  const item = def.products[0];
  const o = priceOutlook(def, item, { prices: {} });
  assert.equal(o.share, 1);
  assert.equal(o.traffic, 1);
  assert.equal(o.grossCents, o.listGrossCents);
});

test('price outlook: dearer sells to fewer and keeps fewer customers coming; cheaper earns less each', () => {
  const def = SPAZA_BUSINESS;
  const item = def.products[0];
  const list = Math.round(item.price * 100);
  const dear = priceOutlook(def, item, { prices: { [item.id]: Math.round(list * 1.3 / PRICING.stepCents) * PRICING.stepCents } });
  assert.ok(dear.share < 1 && dear.buyers < 10);
  assert.ok(dear.traffic < 1, 'footfall falls when prices rise');
  const cheap = priceOutlook(def, item, { prices: { [item.id]: Math.round(list * 0.8 / PRICING.stepCents) * PRICING.stepCents } });
  assert.equal(cheap.share, 1);
  assert.ok(cheap.grossCents < cheap.listGrossCents);
  assert.ok(cheap.traffic >= 1);
});

test('price outlook works for menu items (recipe cost)', () => {
  const def = KOTA_BUSINESS;
  const item = def.menu[0];
  const o = priceOutlook(def, item, { prices: {} });
  assert.ok(o.costCents > 0 && o.grossCents === Math.round(10 * (o.priceCents - o.costCents)));
});

test('hire outlook: wages and running costs rise by the wage; cover falls', () => {
  const o = hireOutlook({ wageCents: 12000, payrollCents: 24000, dailyCostCents: 30000, cashCents: 150000 });
  assert.equal(o.payrollAfterCents, 36000);
  assert.equal(o.dailyCostAfterCents, 42000);
  assert.equal(o.coverNow, 5);
  assert.equal(o.coverAfter, 3);
});

test('equipment: trading days until it slows work and breaks', () => {
  const wear = { perDay: 1, perSale: 0.05 };
  const o = wearOutlook(100, wear, 20, 50);
  assert.equal(o.ratePerDay, 2);
  assert.equal(o.daysToWorn, 26, 'below 50 after the 26th close (48)');
  assert.equal(o.daysToBroken, 50, 'exactly 0 after the 50th close');
  const worn = wearOutlook(10, wear, 30, 50);
  assert.equal(worn.daysToWorn, 0);
  assert.equal(worn.daysToBroken, 4, '10 at 2.5 a day');
  assert.equal(wearOutlook(0, wear, 10, 50).daysToBroken, 0);
  assert.equal(wearOutlook(80, { perDay: 0, perSale: 0 }, 10, 50), null);
  assert.equal(wearOutlook(80, wear, 0, 50).daysToBroken, 80, 'no sales: daily wear only');
});

test('in-stock time: counted from the sales at the start, kept by a save, dropped when wrong', () => {
  const item = { soldTotal: 12 };
  countInStock(item, item.soldTotal, 0);
  assert.equal(item.inStock, undefined, 'no time, nothing counted');
  countInStock(item, item.soldTotal, 30);
  countInStock(item, 15, 20);
  assert.deepEqual(item.inStock, { ticks: 50, from: 12 });

  const b = createLedger(SPAZA_BUSINESS);
  const id = SPAZA_BUSINESS.products[0].id;
  b.products[id].soldTotal = 9;
  b.products[id].inStock = { ticks: 300.04, from: 4 };
  const n = normaliseBusiness(SPAZA_BUSINESS, JSON.parse(JSON.stringify(b)));
  assert.deepEqual(n.products[id].inStock, { ticks: 300, from: 4 });
  b.products[id].inStock = { ticks: 300, from: 20 };
  assert.equal(normaliseBusiness(SPAZA_BUSINESS, JSON.parse(JSON.stringify(b))).products[id].inStock, undefined, 'from above sales is dropped');
});

test('trading while away counts in-stock time with the sales', () => {
  const b = createLedger(SPAZA_BUSINESS);
  const w = { cents: toCents(100000) };
  for (const p of SPAZA_BUSINESS.products) purchaseStock(SPAZA_BUSINESS, b, w, p.id, p.storeCap);
  restockAll(SPAZA_BUSINESS, b);
  let r = 1;
  tradeWhileAway({
    def: SPAZA_BUSINESS, ledger: b, walletCents: toCents(5000), countedMs: 2 * 3600 * 1000,
    customersPerDay: 20, startDayTicks: 0, dayTicks: 600, endDay: () => 0, cfg: OFFLINE,
    rng: () => { r = (r * 16807) % 2147483647; return r / 2147483647; },
  });
  const sold = SPAZA_BUSINESS.products.map(p => b.products[p.id]).filter(s => s.soldTotal > 0);
  assert.ok(sold.length > 0, 'something sold');
  for (const s of sold) {
    assert.ok(s.inStock?.ticks > 0, 'time counted while it had stock');
    assert.equal(s.inStock.from, 0);
  }
});

console.log(`\n${passed} tests passed`);
