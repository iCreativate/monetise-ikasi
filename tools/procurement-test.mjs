// Procurement rules: the game clock, delivery windows and stops, fees,
// landed cost, auto-order sizing, the spending limit and save cleaning.
// Run: node tools/procurement-test.mjs

import assert from 'node:assert/strict';
import { PROCUREMENT as P } from '../src/procurement-config.js';
import { SPAZA_BUSINESS, KOTA_BUSINESS, BUSINESSES } from '../src/business-config.js';
import {
  emptyProcurement, hourAt, ticksAt, clockText, tradingTime, suppliersFor, deliveryFeeCents, scheduleDelivery,
  rollDelivery, landedCosts, defaultSetting, fitSetting, autoOrderQty, fitToLimit, pendingUnits, normaliseProcurement,
} from '../src/procurement-rules.js';
import { createLedger, receiveStock, purchaseStock } from '../src/inventory.js';
import { createFoodLedger, receiveIngredients } from '../src/kitchen.js';

const DAY = 600;
let passed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push(`  ok   ${name}`); }
  catch (e) { results.push(`  FAIL ${name}\n       ${e.message}`); }
}
const none = () => 0;

test('clock maps the trading day onto 06:00–20:00', () => {
  assert.equal(clockText(hourAt(0, DAY)), '06:00');
  assert.equal(clockText(hourAt(DAY / 2, DAY)), '13:00');
  assert.equal(clockText(hourAt(DAY, DAY)), '20:00');
  assert.equal(Math.round(ticksAt(8, DAY)), Math.round(DAY / 7));
  assert.equal(tradingTime(2, 6), 14, 'nights take no time');
});

test('every supplier and window in the config exists', () => {
  for (const s of Object.values(P.suppliers)) for (const w of s.windows) assert.ok(P.windows.some(x => x.id === w), w);
  for (const [id, b] of Object.entries(P.businesses)) {
    assert.ok(P.suppliers[b.default], `${id} default`);
    for (const list of Object.values(b.items)) for (const s of list) assert.ok(P.suppliers[s], s);
  }
});

test('every item of each playable business has a supplier', () => {
  for (const id of Object.keys(P.businesses)) {
    const def = BUSINESSES[id];
    const items = def.allProducts || def.products || def.allIngredients || def.ingredients;
    for (const it of items) assert.ok(suppliersFor(id, it.id).length > 0, `${id}.${it.id}`);
  }
  assert.deepEqual(suppliersFor('spaza_shop', 'bread'), ['sunrise_bakery', 'kasi_wholesale']);
  assert.deepEqual(suppliersFor('spaza_shop', 'chips'), ['kasi_wholesale']);
  assert.deepEqual(suppliersFor('car_wash', 'x'), []);
});

test('delivery fee is waived over the supplier threshold', () => {
  const s = P.suppliers.kasi_wholesale;
  assert.equal(deliveryFeeCents(s, s.freeOverCents - 1), s.feeCents);
  assert.equal(deliveryFeeCents(s, s.freeOverCents), 0);
});

test('an order goes to the first window after the lead time', () => {
  // Bakery: morning only, 3 h lead. At 06:00 day 1 the 08:00 window is too soon.
  const early = scheduleDelivery('sunrise_bakery', { day: 1, earliest: tradingTime(1, 6) + 3 }, none);
  assert.deepEqual(early, { day: 1, window: 'morning', hour: 9 });
  const late = scheduleDelivery('sunrise_bakery', { day: 1, earliest: tradingTime(1, 11) + 3 }, none);
  assert.equal(late.day, 2);
  assert.equal(late.window, 'morning');
  assert.equal(late.hour, 8, 'the lead time ends at 14:00, after the morning window');
  // Cash & carry: midday and afternoon, 2 h lead.
  const cc = scheduleDelivery('kasi_wholesale', { day: 3, earliest: tradingTime(3, 6) + 2 }, none);
  assert.deepEqual(cc, { day: 3, window: 'midday', hour: 12 });
});

test('stops spread through a window and spill into the next', () => {
  const booked = (d, w) => (d === 1 && w === 'midday' ? 3 : 0);
  const third = scheduleDelivery('kasi_wholesale', { day: 1, earliest: 0 }, booked);
  assert.deepEqual(third, { day: 1, window: 'midday', hour: 13.5 });
  const full = (d, w) => (d === 1 && w === 'midday' ? 4 : 0);
  const next = scheduleDelivery('kasi_wholesale', { day: 1, earliest: 0 }, full);
  assert.deepEqual(next, { day: 1, window: 'afternoon', hour: 16 });
});

test('a missed delivery rolls to the next window the supplier serves', () => {
  const o = { supplierId: 'kasi_wholesale', day: 2, window: 'midday', hour: 12.5 };
  assert.deepEqual(rollDelivery(o, none), { day: 2, window: 'afternoon', hour: 16 });
  const o2 = { supplierId: 'kasi_wholesale', day: 2, window: 'afternoon', hour: 16 };
  assert.deepEqual(rollDelivery(o2, none), { day: 3, window: 'midday', hour: 12 });
  const o3 = { supplierId: 'sunrise_bakery', day: 2, window: 'morning', hour: 8 };
  assert.deepEqual(rollDelivery(o3, none), { day: 3, window: 'morning', hour: 8 });
});

test('landed costs add the fee exactly, by value', () => {
  const lines = [{ goodsCents: 1000 }, { goodsCents: 3000 }, { goodsCents: 333 }];
  const c = landedCosts(lines, 3500);
  assert.equal(c.reduce((s, x) => s + x, 0), 4333 + 3500);
  assert.ok(c[1] > c[0]);
  assert.deepEqual(landedCosts([{ goodsCents: 500 }], 0), [500]);
});

test('received stock averages in the landed cost and books nothing', () => {
  const L = createLedger(SPAZA_BUSINESS);
  const before = JSON.stringify(L.today);
  assert.equal(receiveStock(SPAZA_BUSINESS, L, 'bread', 10, 17500), true);
  assert.equal(L.products.bread.store, 10);
  assert.equal(L.products.bread.avgCostCents, 1750);
  assert.equal(L.products.bread.batches.reduce((s, b) => s + b.qty, 0), 10);
  assert.equal(JSON.stringify(L.today), before);
  assert.equal(receiveStock(SPAZA_BUSINESS, L, 'nope', 1, 100), false);
  const K = createFoodLedger(KOTA_BUSINESS);
  assert.equal(receiveIngredients(KOTA_BUSINESS, K, 'russian', 4, 2800), true);
  assert.equal(K.ingredients.russian.avgCostCents, 700);
});

test('buying at once still pays, books and stocks as before', () => {
  const L = createLedger(SPAZA_BUSINESS);
  const w = { cents: 100000 };
  const r = purchaseStock(SPAZA_BUSINESS, L, w, 'chips', 10);
  assert.ok(r.ok);
  assert.equal(L.products.chips.store, 10);
  assert.equal(w.cents, 100000 - r.costCents);
  assert.equal(L.today.purchasesCents, r.costCents);
});

test('auto-order: only at or below the minimum, nothing on order, up to the target', () => {
  const set = { auto: true, min: 10, target: 20 };
  assert.equal(autoOrderQty(set, { held: 11, pending: 0, space: 50 }), 0);
  assert.equal(autoOrderQty(set, { held: 10, pending: 0, space: 50 }), 10);
  assert.equal(autoOrderQty(set, { held: 9, pending: 0, space: 50 }), 11);
  assert.equal(autoOrderQty(set, { held: 4, pending: 5, space: 50 }), 0, 'already on order');
  assert.equal(autoOrderQty(set, { held: 0, pending: 0, space: 6 }), 6, 'storeroom space caps it');
  assert.equal(autoOrderQty({ ...set, auto: false }, { held: 0, pending: 0, space: 50 }), 0);
});

test('settings are fitted to the item', () => {
  const item = { reorderQty: 10, cap: 36 };
  assert.deepEqual(defaultSetting(item), { auto: true, min: 5, target: 20, supplier: null, priority: 'normal' });
  const s = fitSetting({ min: 50, target: 99, supplier: 'nobody', priority: 'urgent', auto: false }, item, ['a', 'b']);
  assert.deepEqual(s, { auto: false, min: 35, target: 36, supplier: 'a', priority: 'normal' });
  assert.equal(fitSetting({ supplier: 'b' }, item, ['a', 'b']).supplier, 'b');
});

test('the limit trims lowest priority first, fee included', () => {
  const s = { feeCents: 1000, freeOverCents: 1e9 };
  const lines = [
    { itemId: 'low', qty: 10, unitCents: 100, priority: 'low' },
    { itemId: 'high', qty: 10, unitCents: 100, priority: 'high' },
  ];
  const fit = fitToLimit(lines, s, 2500);
  assert.deepEqual(fit.lines.map(l => [l.itemId, l.qty]), [['high', 10], ['low', 5]]);
  assert.equal(fit.goodsCents + fit.feeCents, 2500);
  assert.ok(fit.trimmed);
  assert.equal(fitToLimit(lines, s, 900).lines.length, 0, 'nothing fits under the fee');
});

test('pending units count only orders not yet delivered', () => {
  const state = emptyProcurement();
  state.orders.push({ businessId: 'spaza_shop', status: 'scheduled', lines: [{ itemId: 'bread', qty: 5 }] });
  state.orders.push({ businessId: 'spaza_shop', status: 'on_the_way', lines: [{ itemId: 'bread', qty: 2 }] });
  state.orders.push({ businessId: 'kota_takeaway', status: 'scheduled', lines: [{ itemId: 'bread', qty: 9 }] });
  assert.equal(pendingUnits(state, 'spaza_shop', 'bread'), 7);
  assert.equal(pendingUnits(null, 'spaza_shop', 'bread'), 0);
});

test('saved state is cleaned: unowned businesses, unknown suppliers and bad lines dropped', () => {
  const owned = { spaza_shop: {} };
  const raw = {
    orders: [
      { id: 3, businessId: 'spaza_shop', supplierId: 'kasi_wholesale', lines: [{ itemId: 'chips', qty: 4, goodsCents: 2600 }], feeCents: 3500, day: 2, window: 'midday', hour: 12, status: 'on_the_way', auto: true },
      { id: 4, businessId: 'kota_takeaway', supplierId: 'kasi_wholesale', lines: [{ itemId: 'atchar', qty: 1, goodsCents: 80 }] },
      { id: 5, businessId: 'spaza_shop', supplierId: 'acme', lines: [{ itemId: 'chips', qty: 1 }] },
      { id: 6, businessId: 'spaza_shop', supplierId: 'kasi_wholesale', lines: [{ itemId: 'chips', qty: -1 }] },
    ],
    history: [{ id: 1, businessId: 'spaza_shop', supplierId: 'sunrise_bakery', lines: [], outcome: 'delivered', day: 1, hour: 8 }, { outcome: 'lost' }],
    settings: { spaza_shop: { bread: { min: 4, target: 12, extra: 1 } }, kota_takeaway: { egg: {} } },
    limits: { spaza_shop: 50000, kota_takeaway: 1 },
    spent: { spaza_shop: { day: 2, cents: 900 } },
    nextId: 2,
  };
  const p = normaliseProcurement(raw, owned);
  assert.equal(p.orders.length, 1);
  assert.equal(p.orders[0].goodsCents, 2600);
  assert.equal(p.orders[0].status, 'on_the_way');
  assert.equal(p.history.length, 1);
  assert.deepEqual(p.settings, { spaza_shop: { bread: { min: 4, target: 12 } } });
  assert.deepEqual(p.limits, { spaza_shop: 50000 });
  assert.equal(p.nextId, 4, 'ids never repeat');
  assert.deepEqual(normaliseProcurement(undefined, owned), emptyProcurement());
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} procurement tests passed`);
if (passed !== results.length) process.exit(1);
