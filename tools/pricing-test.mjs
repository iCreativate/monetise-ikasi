// Player-set price tests for src/pricing.js and the customer decisions
// that use it (src/customer.js, src/kitchen.js), plus the prices' save
// round trip, against the spaza and the kota shop.
// Run: node tools/pricing-test.mjs   (prints the profit by price level)

import assert from 'node:assert/strict';
import { SPAZA_BUSINESS as SPAZA, KOTA_BUSINESS as KOTA, PRICING } from '../src/business-config.js';
import {
  listPriceCents, priceCents, priceRange, clampPrice, setPrice, unitCostCents, elasticity, acceptChance,
  priceLevel, trafficFactor, saleReputationFactor, cleanPrices,
} from '../src/pricing.js';
import { toCents, createLedger, purchaseStock, restockAll, sellBasket, newTxId, marginPercent } from '../src/inventory.js';
import { pickCustomerProfile, rollBudgetCents, chooseWants, fillBasket, decideAtShelf, basketTotalCents } from '../src/customer.js';
import { createFoodLedger, buyIngredients, chooseFoodOrder, startCooking, sellOrder, newTxId as newFoodTxId, orderTotalCents } from '../src/kitchen.js';
import { SAVE_FORMAT, SAVE_VERSION, checksum, decodeSave, encodeSave, normaliseBusiness, normaliseFoodLedger } from '../src/save-format.js';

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

const product = (id) => SPAZA.products.find(p => p.id === id);
const dish = (id) => KOTA.menu.find(m => m.id === id);
const ALL = [...SPAZA.products.map(p => [SPAZA, p]), ...KOTA.menu.map(m => [KOTA, m])];

function shop() {
  const L = createLedger(SPAZA);
  const w = { cents: toCents(100000) };
  for (const p of SPAZA.products) purchaseStock(SPAZA, L, w, p.id, p.storeCap);
  restockAll(SPAZA, L);
  return L;
}

function kitchen() {
  const L = createFoodLedger(KOTA);
  const w = { cents: toCents(100000) };
  for (const g of KOTA.ingredients) buyIngredients(KOTA, L, w, g.id, g.storeCap);
  return L;
}

test('the range is 80%-130% of the list price in 50c steps', () => {
  const bread = product('bread');
  const r = priceRange(bread);
  assert.equal(r.list, 2100);
  assert.equal(r.min, 1700);
  assert.equal(r.max, 2700);
  for (const [, it] of ALL) {
    const x = priceRange(it);
    assert.ok(x.min >= x.list * PRICING.minShare && x.max <= x.list * PRICING.maxShare + 1e-9, it.id);
    assert.equal(x.min % 50, 0);
    assert.equal(x.max % 50, 0);
  }
});

test('setting a price clamps it, rounds to a step, and the list price is stored as no entry', () => {
  const L = createLedger(SPAZA);
  const bread = product('bread');
  assert.equal(setPrice(L, bread, 9999).priceCents, 2700);
  assert.equal(setPrice(L, bread, 100).priceCents, 1700);
  assert.equal(setPrice(L, bread, 2224).priceCents, 2200);
  assert.equal(L.prices.bread, 2200);
  assert.equal(priceCents(bread, L), 2200);
  setPrice(L, bread, 2100);
  assert.equal('bread' in L.prices, false);
  assert.equal(priceCents(bread, L), 2100);
  assert.equal(setPrice(L, bread, 'abc').ok, false);
  assert.equal(clampPrice(bread, NaN), 2100);
});

test('a shop sale is charged at the business\'s own price, and the margin follows it', () => {
  const L = shop();
  const bread = product('bread');
  setPrice(L, bread, 2400);
  const w = { cents: 0 };
  const r = sellBasket(SPAZA, L, w, newTxId(L), [{ id: 'bread', qty: 2 }]);
  assert.ok(r.ok);
  assert.equal(r.revenueCents, 4800);
  assert.equal(w.cents, 4800);
  assert.equal(basketTotalCents(SPAZA, [{ id: 'bread', qty: 2 }], L), 4800);
  assert.equal(Math.round(marginPercent(bread, L)), Math.round((2400 - 1550) / 2400 * 100));
  assert.equal(Math.round(marginPercent(bread)), Math.round((2100 - 1550) / 2100 * 100));
});

test('sensitivity makes the list price the most profitable price for each item on its own', () => {
  for (const [def, it] of ALL) {
    const e = elasticity(def, it);
    assert.ok(e >= PRICING.minElasticity, it.id);
    const cost = unitCostCents(def, it);
    const r = priceRange(it);
    const L = { prices: {} };
    let best = null;
    for (let p = r.min; p <= r.max; p += r.step) {
      L.prices[it.id] = p;
      const profit = (p - cost) * acceptChance(def, it, L);
      if (!best || profit > best.profit + 1e-9) best = { p, profit };
    }
    // The best step is the list price, or within a step of it when the list is not on the 50c grid.
    assert.ok(Math.abs(best.p - r.list) <= r.step, `${it.id}: best ${best.p} vs list ${r.list}`);
  }
});

test('at or below the list price every customer who wants an item buys it; above it fewer do', () => {
  const L = { prices: {} };
  const bread = product('bread');
  assert.equal(acceptChance(SPAZA, bread, L), 1);
  L.prices.bread = 1700;
  assert.equal(acceptChance(SPAZA, bread, L), 1);
  L.prices.bread = 2400;
  const a = acceptChance(SPAZA, bread, L);
  L.prices.bread = 2700;
  const b = acceptChance(SPAZA, bread, L);
  assert.ok(a < 1 && b < a, `${a} ${b}`);
});

test('a customer turns down an item priced above what they will pay ("too dear")', () => {
  const L = shop();
  setPrice(L, product('bread'), 2700);
  const accept = acceptChance(SPAZA, product('bread'), L);
  const wants = [{ id: 'bread', qty: 1, roll: accept + 0.01 }];
  const fill = fillBasket(SPAZA, L, wants, 100000);
  assert.deepEqual(fill.basket, []);
  assert.deepEqual(fill.unaffordable, ['bread']);
  assert.equal(decideAtShelf(SPAZA, L, wants, 100000, () => 0.99).reason, 'too_dear');
  const keen = [{ id: 'bread', qty: 1, roll: accept - 0.01 }];
  assert.deepEqual(fillBasket(SPAZA, L, keen, 100000).basket, [{ id: 'bread', qty: 1 }]);
  // Wants without a roll (made before prices existed) are never refused on price.
  assert.deepEqual(fillBasket(SPAZA, L, [{ id: 'bread', qty: 1 }], 100000).basket, [{ id: 'bread', qty: 1 }]);
});

test('a lower price lets a fixed budget buy more', () => {
  const L = shop();
  const wants = [{ id: 'bread', qty: 2, roll: 0.5 }];
  assert.equal(fillBasket(SPAZA, L, wants, 3800).basket[0].qty, 1);
  setPrice(L, product('bread'), 1850);
  assert.equal(fillBasket(SPAZA, L, wants, 3800).basket[0].qty, 2);
});

test('kitchen: orders use the kitchen\'s prices; the price agreed at ordering is what is paid', () => {
  const L = kitchen();
  setPrice(L, dish('kota_quarter'), 3300);
  assert.equal(orderTotalCents(KOTA, [{ id: 'kota_quarter', qty: 2 }], L), 6600);
  const order = { items: [{ id: 'kota_quarter', qty: 1 }], state: 'queued', cogsCents: 0, totalCents: orderTotalCents(KOTA, [{ id: 'kota_quarter', qty: 1 }], L) };
  assert.ok(startCooking(KOTA, L, order).ok);
  order.state = 'ready';
  setPrice(L, dish('kota_quarter'), 3900);
  const w = { cents: 0 };
  assert.equal(sellOrder(KOTA, L, w, newFoodTxId(L), order).revenueCents, 3300);
});

test('kitchen: at list prices the order choice draws no extra random numbers', () => {
  const L = kitchen();
  const likes = Object.fromEntries(KOTA.menu.map(m => [m.id, 1]));
  const available = KOTA.menu.map(m => m.id);
  let calls = 0;
  const rng = seeded(5);
  const counted = () => { calls++; return rng(); };
  chooseFoodOrder(KOTA, L, { likes, budgetCents: 100000, count: 3, available, rng: counted });
  assert.equal(calls, 3, 'one draw per pick');
  for (const m of KOTA.menu) setPrice(L, m, priceRange(m).max);
  const r = chooseFoodOrder(KOTA, L, { likes, budgetCents: 100000, count: 50, available, rng: seeded(9) });
  const share = r.items.reduce((n, it) => n + it.qty, 0) / 50;
  assert.ok(share > 0.2 && share < 0.9, `kept ${share}`);
});

test('footfall: the price level moves customers within the allowed range', () => {
  const L = { prices: {} };
  assert.equal(priceLevel(SPAZA, L), 1);
  assert.equal(trafficFactor(SPAZA, L), 1);
  for (const p of SPAZA.products) L.prices[p.id] = priceRange(p).max;
  const dear = trafficFactor(SPAZA, L);
  for (const p of SPAZA.products) L.prices[p.id] = priceRange(p).min;
  const cheap = trafficFactor(SPAZA, L);
  assert.ok(dear < 1 && dear >= PRICING.trafficRange[0], `dear ${dear}`);
  assert.ok(cheap > 1 && cheap <= PRICING.trafficRange[1], `cheap ${cheap}`);
});

test('reputation per sale: more for fair prices, less and then negative for dear ones', () => {
  const find = (id) => product(id);
  const L = { prices: {} };
  const basket = [{ id: 'bread', qty: 1 }];
  assert.equal(saleReputationFactor(basket, find, L), 1);
  L.prices.bread = 1700;
  assert.ok(saleReputationFactor(basket, find, L) > 1.3);
  L.prices.bread = 2300;
  const steep = saleReputationFactor(basket, find, L);
  assert.ok(steep > 0 && steep < 1, `${steep}`);
  L.prices.bread = 2700;
  assert.ok(saleReputationFactor(basket, find, L) < 0);
  assert.ok(saleReputationFactor(basket, find, L) >= -1);
});

test('loading keeps valid prices, clamps the rest and drops unknown items', () => {
  const raw = { bread: 2200, milk: 99999, eggs: 'x', ghost: 500, water: 900 };
  assert.deepEqual(cleanPrices(SPAZA, raw), { bread: 2200, milk: priceRange(product('milk')).max });
  assert.deepEqual(cleanPrices(SPAZA, null), {});
  assert.deepEqual(cleanPrices(KOTA, { kota_quarter: 1000 }), { kota_quarter: priceRange(dish('kota_quarter')).min });
});

test(`prices survive a save; a version 7 save loads as ${SAVE_VERSION} at list prices`, () => {
  const S = shop();
  setPrice(S, product('chips'), 1200);
  S.openingStockCents = 0;
  S.customerStats = { arrived: 0, paid: 0, lost: {} };
  S.demand = { ticks: 0, arrivals: 0 };
  S.stats = { daysClosed: 0, profitableDays: 0, expensesCents: 0, costs: null };
  S.history = [];
  const K = kitchen();
  setPrice(K, dish('kota_full'), 6000);
  K.customerStats = { arrived: 0, served: 0, lost: {} };
  K.stats = { daysClosed: 0, profitableDays: 0, expensesCents: 0, costs: null };
  K.history = [];
  const data = {
    companyType: 'fashion_retail', money: 1000, totalRevenue: 0, reputation: 40, day: 2, dayTicks: 0, debt: 0,
    business: S, ledgers: { kota_takeaway: K }, staff: [], world: { plots: {}, expansions: [] },
    progress: { bonusXp: 0, completed: [], claimed: [], achievements: {} }, empire: { businesses: {}, log: [] },
  };
  const d = decodeSave(encodeSave(data, { savedAt: 1, lastActiveAt: 1, sessionId: 'p' }));
  assert.ok(d.ok, d.reason);
  assert.deepEqual(normaliseBusiness(SPAZA, d.save.data.business).prices, { chips: 1200 });
  assert.deepEqual(normaliseFoodLedger(KOTA, 'kota_takeaway', d.save.data.ledgers.kota_takeaway).prices, { kota_full: 6000 });

  const old = JSON.parse(JSON.stringify(data));
  delete old.business.prices;
  delete old.ledgers.kota_takeaway.prices;
  const body = JSON.stringify(old);
  const v7 = decodeSave(JSON.stringify({ format: SAVE_FORMAT, version: 7, savedAt: 1, lastActiveAt: 1, checksum: checksum(body), data: old }));
  assert.ok(v7.ok, v7.reason);
  assert.equal(v7.migratedFrom, 7);
  assert.deepEqual(v7.save.data.business.prices, {});
  assert.deepEqual(v7.save.data.ledgers.kota_takeaway.prices, {});
});

// Expected gross profit per arriving spaza customer when every price is set
// to the same share of list, through the real customer decisions, times the
// footfall factor. With service speed the limit, profit per customer is
// what a price change trades off.
function spazaProfitAt(share, n = 20000) {
  const L = shop();
  for (const p of SPAZA.products) setPrice(L, p, Math.round(listPriceCents(p) * share));
  const rng = seeded(42);
  let profit = 0, buyers = 0;
  for (let i = 0; i < n; i++) {
    for (const p of SPAZA.products) L.products[p.id].shelf = p.shelfCap;
    const profile = pickCustomerProfile(SPAZA.customers.roster, new Map(), rng);
    const wants = chooseWants(SPAZA, profile, rng);
    const d = decideAtShelf(SPAZA, L, wants, rollBudgetCents(profile, rng), rng);
    if (!d.buy) continue;
    buyers++;
    for (const it of d.basket) profit += (priceCents(product(it.id), L) - unitCostCents(SPAZA, product(it.id))) * it.qty;
  }
  return { perCustomer: profit / n, buyers: buyers / n, traffic: trafficFactor(SPAZA, L) };
}

const table = [];
test('spaza: market prices earn the most per day; overcharging earns less', () => {
  for (const share of [0.8, 0.9, 1, 1.1, 1.2, 1.3]) {
    const r = spazaProfitAt(share);
    table.push({ share, ...r, perDay: r.perCustomer * r.traffic });
  }
  const at = (s) => table.find(x => x.share === s).perDay;
  assert.ok(at(1) > at(1.2) && at(1) > at(1.3), 'dear prices earn less');
  assert.ok(at(1) > at(0.8), 'deep discounts earn less (they buy reputation instead)');
  assert.ok(at(1) >= Math.max(...table.map(x => x.perDay)) * 0.97, 'list is (near) the best');
});

console.log(results.join('\n'));
console.log('\nspaza, every price at one share of list (gross profit per arriving customer x footfall):');
for (const r of table) {
  console.log(`  ${Math.round(r.share * 100)}%: ${Math.round(r.buyers * 100)}% buy, R${(r.perCustomer / 100).toFixed(2)} per customer, footfall x${r.traffic.toFixed(2)}, R${(r.perDay / 100).toFixed(2)} per customer at list footfall`);
}
console.log(`\n${passed}/${results.length} passed`);
if (passed !== results.length) process.exit(1);
