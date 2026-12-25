// Business books tests: operating cost lines, capital, day close, history
// and their save round trip (src/inventory.js, src/kitchen.js,
// src/save-format.js) for the spaza and the kota shop.
// Run: node tools/finance-test.mjs

import assert from 'node:assert/strict';
import { SPAZA_BUSINESS as SPAZA, KOTA_BUSINESS as KOTA, FINANCE } from '../src/business-config.js';
import {
  toCents, createLedger, purchaseStock, restockAll, sellBasket, newTxId, closeDay, recordCapital,
  emptyCosts, costTotalCents, COST_LINES, inventoryValueCents,
} from '../src/inventory.js';
import {
  createFoodLedger, buyIngredients, startCooking, sellOrder, wasteOrder, closeFoodDay, newTxId as newFoodTxId,
  ingredientValueCents,
} from '../src/kitchen.js';
import {
  SAVE_FORMAT, SAVE_VERSION, checksum, encodeSave, decodeSave, normaliseBusiness, normaliseFoodLedger,
} from '../src/save-format.js';

let passed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push(`  ok   ${name}`); }
  catch (e) { results.push(`  FAIL ${name}\n       ${e.message}`); }
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const KEEP = FINANCE.historyDays;
// Level 1 spaza: rent R20, one assistant R100. Level 1 kota: rent R30, cook R130, gas and power R35.
const SPAZA_DAY = { wagesCents: 10000, rentCents: 2000, utilitiesCents: 0, upkeepCents: 0, maintenanceCents: 0 };
const KOTA_DAY = { wagesCents: 13000, rentCents: 3000, utilitiesCents: 3500, upkeepCents: 0, maintenanceCents: 0 };

function withExtras(L) {
  L.stats = { daysClosed: 0, profitableDays: 0, expensesCents: 0, costs: emptyCosts() };
  L.history = [];
  return L;
}

function shop(walletCents = toCents(10000)) {
  const L = withExtras(createLedger(SPAZA));
  const w = { cents: walletCents };
  for (const p of SPAZA.products) purchaseStock(SPAZA, L, w, p.id, p.reorderQty);
  restockAll(SPAZA, L);
  return { L, w };
}

function kitchen(walletCents = toCents(10000)) {
  const L = withExtras(createFoodLedger(KOTA));
  const w = { cents: walletCents };
  for (const g of KOTA.ingredients) buyIngredients(KOTA, L, w, g.id, g.reorderQty);
  return { L, w };
}

function sellFood(L, w, items) {
  const order = { items, state: 'queued', cogsCents: 0 };
  assert.ok(startCooking(KOTA, L, order).ok);
  order.state = 'ready';
  return sellOrder(KOTA, L, w, newFoodTxId(L), order);
}

test('a day close books each cost line, and net = takings - cost of goods - running costs', () => {
  const { L, w } = shop();
  const sale = sellBasket(SPAZA, L, w, newTxId(L), [{ id: SPAZA.products[0].id, qty: 2 }]);
  assert.ok(sale.ok);
  const y = closeDay(L, SPAZA_DAY, { day: 3, keep: KEEP });
  assert.deepEqual(y.costs, SPAZA_DAY);
  assert.equal(y.expensesCents, 12000);
  assert.equal(y.grossCents, sale.revenueCents - sale.cogsCents);
  assert.equal(y.netCents, sale.revenueCents - sale.cogsCents - 12000);
  assert.deepEqual(L.stats.costs, SPAZA_DAY);
  assert.equal(L.stats.expensesCents, 12000);
});

test('stock bought is not a running cost: it reaches profit only as cost of goods when sold', () => {
  const { L, w } = shop();
  const before = w.cents;
  const p = SPAZA.products[1];
  purchaseStock(SPAZA, L, w, p.id, 5);
  assert.equal(before - w.cents, toCents(p.wholesale) * 5, 'cash pays for the stock');
  const y = closeDay(L, emptyCosts(), { day: 1, keep: KEEP });
  assert.equal(y.purchasesCents, L.yesterday.purchasesCents);
  assert.ok(y.purchasesCents > 0);
  assert.equal(y.netCents, 0, 'no sales, no running costs: no profit or loss');
});

test('capital spending is recorded for the day but never reaches net profit', () => {
  const { L } = shop();
  recordCapital(L, toCents(3500));
  recordCapital(L, toCents(250));
  const y = closeDay(L, SPAZA_DAY, { day: 2, keep: KEEP });
  assert.equal(y.capitalCents, toCents(3750));
  assert.equal(y.netCents, -12000);
  assert.equal(L.history[0].capitalCents, toCents(3750));
  assert.equal(L.lifetime.capitalCents, toCents(3750));
  assert.equal(L.today.capitalCents, 0, 'the new day starts at zero');
});

test('each day is booked once: lifetime totals equal the sum of the closed days', () => {
  const { L } = shop();
  for (let d = 1; d <= 5; d++) closeDay(L, d % 2 ? SPAZA_DAY : { ...SPAZA_DAY, upkeepCents: 500 }, { day: d, keep: KEEP });
  assert.equal(L.history.length, 5);
  assert.equal(L.stats.expensesCents, L.history.reduce((t, x) => t + x.expensesCents, 0));
  for (const k of COST_LINES) assert.equal(L.stats.costs[k], L.history.reduce((t, x) => t + x[k], 0), k);
  assert.equal(L.stats.costs.upkeepCents, 1000);
});

test(`history keeps the last ${KEEP} days, newest last`, () => {
  const { L } = shop();
  for (let d = 1; d <= KEEP + 5; d++) closeDay(L, SPAZA_DAY, { day: d, keep: KEEP });
  assert.equal(L.history.length, KEEP);
  assert.equal(L.history[0].day, 6);
  assert.equal(L.history[KEEP - 1].day, KEEP + 5);
  assert.equal(L.stats.expensesCents, 12000 * (KEEP + 5), 'lifetime totals are not trimmed');
});

test('one amount in cents is still accepted and booked as upkeep', () => {
  const { L } = shop();
  const y = closeDay(L, 1500);
  assert.equal(y.expensesCents, 1500);
  assert.equal(y.costs.upkeepCents, 1500);
  assert.equal(L.history.length, 0, 'no history without keep');
});

test('kitchen: cost lines, recipe use, waste in cost of goods, history', () => {
  const { L, w } = kitchen();
  const breadBefore = L.ingredients.bread_quarter.store;
  const sale = sellFood(L, w, [{ id: 'kota_quarter', qty: 2 }]);
  assert.ok(sale.ok);
  assert.equal(breadBefore - L.ingredients.bread_quarter.store, 2, 'two quarter loaves used');
  const wasted = { items: [{ id: 'slap_chips', qty: 1 }], state: 'queued', cogsCents: 0 };
  assert.ok(startCooking(KOTA, L, wasted).ok);
  wasteOrder(L, wasted);
  const y = closeFoodDay(L, KOTA_DAY, { day: 4, keep: KEEP });
  assert.equal(y.revenueCents, toCents(60));
  assert.equal(y.wasteCents, wasted.cogsCents);
  assert.equal(y.cogsCents, sale.cogsCents + wasted.cogsCents);
  assert.equal(y.expensesCents, costTotalCents(KOTA_DAY));
  assert.equal(y.netCents, toCents(60) - y.cogsCents - toCents(195));
  assert.equal(L.history[0].wasteCents, wasted.cogsCents);
});

// A random month of trading: cash must equal start + takings - stock bought
// - running costs - capital, and the books must equal takings - cost of
// goods - running costs, to the cent.
test('a month of random trading reconciles cash and books for both ledgers', () => {
  const rng = seeded(11);
  const wallet = { cents: toCents(20000) };
  const start = wallet.cents;
  const S = withExtras(createLedger(SPAZA));
  const K = withExtras(createFoodLedger(KOTA));
  let capital = 0;
  const stockStart = inventoryValueCents(SPAZA, S) + ingredientValueCents(KOTA, K);
  for (let day = 1; day <= 30; day++) {
    for (const p of SPAZA.products) if (rng() < 0.3) purchaseStock(SPAZA, S, wallet, p.id, 1 + Math.floor(rng() * 5));
    for (const g of KOTA.ingredients) if (rng() < 0.3) buyIngredients(KOTA, K, wallet, g.id, 1 + Math.floor(rng() * 10));
    restockAll(SPAZA, S);
    if (rng() < 0.1) { const c = toCents(500); wallet.cents -= c; recordCapital(K, c); capital += c; }
    for (let i = 0; i < 8; i++) {
      const p = SPAZA.products[Math.floor(rng() * SPAZA.products.length)];
      sellBasket(SPAZA, S, wallet, newTxId(S), [{ id: p.id, qty: 1 }]);
      const m = KOTA.menu[Math.floor(rng() * KOTA.menu.length)];
      const order = { items: [{ id: m.id, qty: 1 }], state: 'queued', cogsCents: 0 };
      if (startCooking(KOTA, K, order).ok) {
        if (rng() < 0.1) wasteOrder(K, order);
        else { order.state = 'ready'; sellOrder(KOTA, K, wallet, newFoodTxId(K), order); }
      }
    }
    wallet.cents -= costTotalCents(SPAZA_DAY) + costTotalCents(KOTA_DAY);
    closeDay(S, SPAZA_DAY, { day, keep: KEEP });
    closeFoodDay(K, KOTA_DAY, { day, keep: KEEP });
  }
  const rows = [...S.history, ...K.history];
  const sum = (k) => rows.reduce((t, x) => t + x[k], 0);
  assert.equal(S.history.length, 30);
  assert.equal(wallet.cents, start + sum('revenueCents') - sum('purchasesCents') - sum('expensesCents') - capital, 'cash reconciles');
  assert.equal(sum('capitalCents'), capital);
  assert.equal(sum('netCents'), sum('revenueCents') - sum('cogsCents') - sum('expensesCents'), 'profit and loss matches');
  const stockEnd = inventoryValueCents(SPAZA, S) + ingredientValueCents(KOTA, K);
  // Stock held moves by what was bought less what was sold or wasted (cost of goods), within rounding of average cost.
  assert.ok(Math.abs((stockEnd - stockStart) - (sum('purchasesCents') - sum('cogsCents'))) <= 200, 'stock value reconciles');
});

test('history, cost lines and capital survive a save and load unchanged', () => {
  const { L } = shop();
  recordCapital(L, toCents(400));
  for (let d = 1; d <= 3; d++) closeDay(L, SPAZA_DAY, { day: d, keep: KEEP });
  L.openingStockCents = 0;
  L.customerStats = { arrived: 0, paid: 0, lost: { nothing: 0, too_dear: 0, just_looking: 0, walk_out: 0, impatient: 0 } };
  L.demand = { ticks: 0, arrivals: 0 };
  const K = kitchen().L;
  closeFoodDay(K, KOTA_DAY, { day: 1, keep: KEEP });
  K.customerStats = { arrived: 0, served: 0, lost: { out_of_stock: 0, budget: 0, not_on_menu: 0, impatient: 0, closed: 0 } };
  K.demand = { ticks: 0, arrivals: 0 };
  const data = {
    companyType: 'fashion_retail', money: 1000, totalRevenue: 0, reputation: 40, day: 4, dayTicks: 0, debt: 0,
    business: L, ledgers: { kota_takeaway: K }, staff: [], world: { plots: {}, expansions: [] },
    progress: { bonusXp: 0, completed: [], claimed: [], achievements: {} }, empire: { businesses: {}, log: [] },
  };
  const d = decodeSave(encodeSave(data, { savedAt: 1, lastActiveAt: 1, sessionId: 'f' }));
  assert.ok(d.ok, d.reason);
  const S2 = normaliseBusiness(SPAZA, d.save.data.business);
  const K2 = normaliseFoodLedger(KOTA, 'kota_takeaway', d.save.data.ledgers.kota_takeaway);
  assert.deepEqual(S2.history, JSON.parse(JSON.stringify(L.history)));
  assert.deepEqual(S2.yesterday.costs, SPAZA_DAY);
  assert.deepEqual(S2.stats.costs, { wagesCents: 30000, rentCents: 6000, utilitiesCents: 0, upkeepCents: 0, maintenanceCents: 0 });
  assert.equal(S2.lifetime.capitalCents, toCents(400));
  assert.deepEqual(K2.history, JSON.parse(JSON.stringify(K.history)));
  assert.deepEqual(K2.stats.costs, KOTA_DAY);
});

test('a long or damaged history is trimmed and cleaned on load', () => {
  const { L } = shop();
  L.history = Array.from({ length: KEEP + 10 }, (_, i) => ({ day: i + 1, netCents: 100, revenueCents: 'x' }));
  L.history.push('junk');
  const n = normaliseBusiness(SPAZA, L);
  assert.equal(n.history.length, KEEP);
  assert.equal(n.history[0].day, 11);
  assert.equal(n.history[0].revenueCents, 0);
  assert.equal(n.history[0].wagesCents, 0);
});

test(`a version 6 save loads as version ${SAVE_VERSION} with an empty history and unitemised old costs`, () => {
  const { L } = shop();
  delete L.history;
  L.stats = { daysClosed: 4, profitableDays: 1, expensesCents: 48000 };
  L.yesterday = { ...L.today, expensesCents: 12000, grossCents: 0, netCents: -12000 };
  L.openingStockCents = 0;
  L.customerStats = { arrived: 0, paid: 0, lost: {} };
  L.demand = { ticks: 0, arrivals: 0 };
  const data = {
    companyType: 'fashion_retail', money: 1000, totalRevenue: 0, reputation: 40, day: 5, dayTicks: 0, debt: 0,
    business: L, ledgers: {}, staff: [], world: { plots: {}, expansions: [] },
    progress: { bonusXp: 0, completed: [], claimed: [], achievements: {} }, empire: { businesses: {}, log: [] },
  };
  const body = JSON.stringify(data);
  const d = decodeSave(JSON.stringify({ format: SAVE_FORMAT, version: 6, savedAt: 1, lastActiveAt: 1, checksum: checksum(body), data }));
  assert.ok(d.ok, d.reason);
  assert.equal(d.migratedFrom, 6);
  assert.deepEqual(d.save.data.business.history, []);
  const n = normaliseBusiness(SPAZA, d.save.data.business);
  assert.equal(n.yesterday.costs, null, 'yesterday was closed before itemising');
  assert.equal(n.stats.costs, null);
  assert.equal(n.stats.expensesCents, 48000, 'lifetime running costs are kept');
  closeDay(n, SPAZA_DAY, { day: 5, keep: KEEP });
  assert.deepEqual(n.stats.costs, SPAZA_DAY, 'itemising starts from the next close');
  assert.equal(n.stats.expensesCents, 60000);
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} passed`);
if (passed !== results.length) process.exit(1);
