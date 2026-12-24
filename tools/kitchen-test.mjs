// Kitchen ledger tests for src/kitchen.js against the kota shop definition,
// plus the kota catalogue entry and its upgrades.
// Run: node tools/kitchen-test.mjs

import assert from 'node:assert/strict';
import { KOTA_BUSINESS as DEF } from '../src/business-config.js';
import { BUSINESS_CATALOG } from '../src/business-catalog.js';
import { applyUpgrades, upgradeCheck, isPlayable } from '../src/business-registry.js';
import { toCents } from '../src/inventory.js';
import {
  createFoodLedger, buyIngredients, affordableIngredientQty, ingredientSpace, reservedUnits, portionsLeft,
  canMakeOrder, orderTotalCents, startCooking, newTxId, sellOrder, wasteOrder, recordLostSale, closeFoodDay,
  ingredientValueCents, ingredientStatus, lowIngredients, chooseFoodOrder, menuItem,
} from '../src/kitchen.js';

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

const ENTRY = BUSINESS_CATALOG.find(b => b.id === 'kota_takeaway');
// The stage-1 menu; dishes of bigger stages are tested in growth-test.mjs.
const ALL_ITEMS = DEF.menu.filter(m => !m.minLevel).map(m => m.id);

// Every ingredient bought once, so the average cost is the unit cost.
function stocked(qty = 20) {
  const L = createFoodLedger(DEF);
  const w = { cents: toCents(100000) };
  for (const g of DEF.ingredients) assert.ok(buyIngredients(DEF, L, w, g.id, Math.min(qty, g.storeCap)).ok);
  return L;
}

function order(items, state = 'queued') {
  return { id: null, items, state, cogsCents: 0 };
}

// ─── Definition ────────────────────────────────────────────

test('the kota shop is playable and its menu matches the catalogue', () => {
  assert.ok(isPlayable(ENTRY));
  assert.equal(ENTRY.playableDef, DEF.id);
  for (const p of ENTRY.products) {
    const m = DEF.menu.find(x => x.id === p.id);
    assert.ok(m, p.id);
    assert.equal(m.price, p.price, p.id);
    assert.deepEqual(m.recipe, p.recipe, p.id);
  }
  const equipment = ENTRY.equipment.map(e => e.id);
  for (const m of DEF.menu) {
    for (const e of m.needs) assert.ok(equipment.includes(e), `${m.id} needs ${e}`);
    for (const g of Object.keys(m.recipe)) assert.ok(DEF.ingredients.some(x => x.id === g), `${m.id}: ${g}`);
  }
  for (const g of ENTRY.ingredients) assert.equal(DEF.ingredients.find(x => x.id === g.id)?.unitCost, g.unitCost, g.id);
  const cook = ENTRY.employees[0];
  assert.equal(DEF.staff[cook.role].characterId, cook.characterId);
  assert.equal(DEF.staff[cook.role].dailyWage, cook.wagePerDay);
  assert.equal(DEF.utilitiesPerDay, ENTRY.operating.utilitiesPerDay);
});

test('every menu item sells above the cost of its ingredients', () => {
  for (const m of DEF.menu) {
    const cost = Object.entries(m.recipe).reduce((t, [g, n]) => t + toCents(DEF.ingredients.find(x => x.id === g).unitCost) * n, 0);
    assert.ok(toCents(m.price) > cost, `${m.id}: ${m.price} vs ${cost / 100}`);
  }
});

test('a new ledger is empty plain data', () => {
  const L = createFoodLedger(DEF);
  assert.deepEqual(JSON.parse(JSON.stringify(L)), L);
  assert.equal(L.kind, 'food');
  assert.ok(Object.values(L.ingredients).every(s => s.store === 0));
  assert.equal(ingredientValueCents(DEF, L), 0);
});

// ─── Buying ────────────────────────────────────────────────

test('buying: storeroom space, cash and invalid amounts', () => {
  const L = createFoodLedger(DEF);
  const w = { cents: toCents(100) };
  assert.equal(buyIngredients(DEF, L, w, 'russian', 0).reason, 'invalid_quantity');
  assert.equal(buyIngredients(DEF, L, w, 'russian', 1.5).reason, 'invalid_quantity');
  assert.equal(buyIngredients(DEF, L, w, 'caviar', 1).reason, 'unknown_ingredient');
  assert.equal(buyIngredients(DEF, L, w, 'russian', 61).reason, 'storeroom_full');
  assert.equal(buyIngredients(DEF, L, w, 'russian', 20).reason, 'insufficient_funds');
  assert.equal(w.cents, toCents(100), 'a failed order costs nothing');
  assert.equal(L.ingredients.russian.store, 0);
  assert.equal(affordableIngredientQty(DEF, L, w, 'russian', 20), 15);
  const r = buyIngredients(DEF, L, w, 'russian', 15);
  assert.ok(r.ok);
  assert.equal(r.costCents, 9750);
  assert.equal(w.cents, 250);
  assert.equal(L.today.purchasesCents, 9750);
  assert.equal(ingredientSpace(DEF, L, 'russian'), 45);
});

test('buying at a new price keeps a weighted average cost', () => {
  const L = createFoodLedger(DEF);
  const w = { cents: toCents(1000) };
  buyIngredients(DEF, L, w, 'egg', 10);                      // 10 × 260
  const dear = { ...DEF, ingredients: DEF.ingredients.map(g => (g.id === 'egg' ? { ...g, unitCost: 3.6 } : g)) };
  buyIngredients(dear, L, w, 'egg', 10);                     // 10 × 360
  assert.equal(L.ingredients.egg.avgCostCents, 310);
  assert.equal(ingredientValueCents(DEF, L), 6200);
});

// ─── Cooking ───────────────────────────────────────────────

test('cooking takes the whole recipe out of the storeroom, or nothing', () => {
  const L = stocked();
  const o = order([{ id: 'kota_full', qty: 2 }]);
  const before = ingredientValueCents(DEF, L);
  const r = startCooking(DEF, L, o);
  assert.ok(r.ok);
  assert.equal(o.state, 'cooking');
  assert.equal(L.ingredients.polony_slice.store, 20 - 4);
  assert.equal(L.ingredients.russian.store, 20 - 2);
  assert.equal(before - ingredientValueCents(DEF, L), o.cogsCents);
  assert.equal(startCooking(DEF, L, o).reason, 'not_queued');

  const empty = createFoodLedger(DEF);
  buyIngredients(DEF, empty, { cents: toCents(100) }, 'chips_portion', 5);
  const big = order([{ id: 'kota_quarter', qty: 1 }]);
  assert.equal(startCooking(DEF, empty, big).reason, 'out_of_stock');
  assert.equal(empty.ingredients.chips_portion.store, 5, 'nothing taken');
  assert.equal(big.state, 'queued');
});

test('orders waiting for the cook hold back their ingredients', () => {
  const L = createFoodLedger(DEF);
  buyIngredients(DEF, L, { cents: toCents(1000) }, 'chips_portion', 3);
  const queued = [order([{ id: 'slap_chips', qty: 2 }])];
  const held = reservedUnits(DEF, queued);
  assert.deepEqual(held, { chips_portion: 2 });
  assert.equal(portionsLeft(DEF, L, 'slap_chips'), 3);
  assert.equal(portionsLeft(DEF, L, 'slap_chips', held), 1);
  assert.equal(canMakeOrder(DEF, L, [{ id: 'slap_chips', qty: 2 }], held), false);
  assert.equal(canMakeOrder(DEF, L, [{ id: 'slap_chips', qty: 1 }], held), true);
  assert.deepEqual(reservedUnits(DEF, [order([{ id: 'slap_chips', qty: 2 }], 'cooking')]), {}, 'cooking orders already took theirs');
});

// ─── Selling ───────────────────────────────────────────────

test('an order is paid once, when it is ready', () => {
  const L = stocked();
  const w = { cents: 0 };
  const o = order([{ id: 'kota_quarter', qty: 1 }, { id: 'cold_drink', qty: 2 }]);
  const tx = newTxId(L);
  startCooking(DEF, L, o);
  assert.equal(sellOrder(DEF, L, w, tx, o).reason, 'not_ready');
  assert.equal(w.cents, 0);
  assert.equal(L.today.failedSales, 1);
  o.state = 'ready';
  const r = sellOrder(DEF, L, w, tx, o);
  assert.ok(r.ok);
  assert.equal(r.revenueCents, orderTotalCents(DEF, o.items));
  assert.equal(r.revenueCents, toCents(30 + 2 * 14));
  assert.equal(w.cents, r.revenueCents);
  assert.equal(o.state, 'collected');
  assert.equal(L.menu.cold_drink.soldTotal, 2);
  assert.equal(L.today.unitsSold, 3);
  o.state = 'ready';
  assert.equal(sellOrder(DEF, L, w, tx, o).reason, 'duplicate_transaction');
  assert.equal(w.cents, r.revenueCents);
});

test('food made for a customer who left is wasted at cost', () => {
  const L = stocked();
  const o = order([{ id: 'russian_chips', qty: 1 }]);
  startCooking(DEF, L, o);
  const cost = o.cogsCents;
  assert.equal(wasteOrder(L, o), cost);
  assert.equal(o.state, 'wasted');
  assert.equal(L.today.wasteCents, cost);
  assert.equal(L.today.cogsCents, cost, 'waste is part of the cost of goods');
  assert.equal(wasteOrder(L, o), 0, 'only once');
  assert.equal(wasteOrder(L, order([{ id: 'slap_chips', qty: 1 }])), 0, 'nothing cooked, nothing wasted');
});

test('day close: net = takings - cost of goods (with waste) - expenses', () => {
  const L = stocked();
  const w = { cents: 0 };
  const sold = order([{ id: 'kota_full', qty: 1 }]);
  startCooking(DEF, L, sold);
  sold.state = 'ready';
  sellOrder(DEF, L, w, newTxId(L), sold);
  const lost = order([{ id: 'slap_chips', qty: 1 }]);
  startCooking(DEF, L, lost);
  wasteOrder(L, lost);
  recordLostSale(L);
  const purchases = L.today.purchasesCents;
  const day = closeFoodDay(L, 19500);
  assert.equal(day.revenueCents, 5500);
  assert.equal(day.cogsCents, sold.cogsCents + lost.cogsCents);
  assert.equal(day.grossCents, 5500 - day.cogsCents);
  assert.equal(day.netCents, day.grossCents - 19500);
  assert.equal(day.purchasesCents, purchases, 'buying stock is not an expense');
  assert.equal(day.lostSales, 1);
  assert.equal(L.today.revenueCents, 0);
  assert.equal(L.lifetime.revenueCents, 5500);
});

test('stock status: low and out', () => {
  const L = createFoodLedger(DEF);
  assert.equal(ingredientStatus(DEF, L, 'egg'), 'out');
  buyIngredients(DEF, L, { cents: toCents(1000) }, 'egg', 12);   // 20% of 60
  assert.equal(ingredientStatus(DEF, L, 'egg'), 'low');
  buyIngredients(DEF, L, { cents: toCents(1000) }, 'egg', 1);
  assert.equal(ingredientStatus(DEF, L, 'egg'), 'ok');
  assert.ok(!lowIngredients(DEF, L).includes('egg'));
  assert.ok(lowIngredients(DEF, L).includes('russian'));
});

// ─── Customers' choices ────────────────────────────────────

test('a customer orders what they like, within budget and stock', () => {
  const L = stocked();
  const rng = seeded(5);
  for (const profile of DEF.customers.roster) {
    for (let i = 0; i < 50; i++) {
      const budgetCents = toCents(profile.budget[0] + Math.floor(rng() * (profile.budget[1] - profile.budget[0] + 1)));
      const c = chooseFoodOrder(DEF, L, { likes: profile.likes, budgetCents, count: profile.items[1], available: ALL_ITEMS, rng });
      assert.ok(c.totalCents <= budgetCents, profile.characterId);
      assert.equal(c.totalCents, orderTotalCents(DEF, c.items));
      for (const it of c.items) assert.ok(profile.likes[it.id] > 0 || menuItem(DEF, it.id).appeal > 0, `${profile.characterId} ordered ${it.id}`);
      assert.ok(canMakeOrder(DEF, L, c.items));
      if (c.items.length) assert.equal(c.reason, 'ok');
    }
  }
});

test('order choice: sold out, off the menu, too dear', () => {
  const likes = { kota_quarter: 1 };
  const empty = createFoodLedger(DEF);
  assert.equal(chooseFoodOrder(DEF, empty, { likes, budgetCents: 10000, count: 1, available: ALL_ITEMS }).reason, 'out_of_stock');
  const L = stocked();
  const noFryer = chooseFoodOrder(DEF, L, { likes, budgetCents: 10000, count: 1, available: ['cold_drink'] });
  assert.equal(noFryer.reason, 'not_on_menu');
  assert.deepEqual(noFryer.items, []);
  assert.equal(chooseFoodOrder(DEF, L, { likes, budgetCents: 2000, count: 1, available: ALL_ITEMS }).reason, 'budget');
  const held = { bread_quarter: 20 };
  assert.equal(chooseFoodOrder(DEF, L, { likes, budgetCents: 10000, count: 1, available: ALL_ITEMS, reserved: held }).reason, 'out_of_stock',
    'stock held for earlier orders is not offered again');
});

// ─── Money ─────────────────────────────────────────────────

test('money is conserved: cash + ingredients at cost moves only by gross profit', () => {
  const L = stocked(60);
  const w = { cents: toCents(2000) };
  const start = w.cents + ingredientValueCents(DEF, L);
  const rng = seeded(11);
  for (let i = 0; i < 400; i++) {
    const p = DEF.customers.roster[Math.floor(rng() * DEF.customers.roster.length)];
    const c = chooseFoodOrder(DEF, L, { likes: p.likes, budgetCents: toCents(p.budget[1]), count: p.items[1], available: ALL_ITEMS, rng });
    if (!c.items.length) continue;
    const o = order(c.items);
    if (!startCooking(DEF, L, o).ok) continue;
    if (rng() < 0.15) { wasteOrder(L, o); continue; }
    o.state = 'ready';
    assert.ok(sellOrder(DEF, L, w, newTxId(L), o).ok);
  }
  for (const s of Object.values(L.ingredients)) assert.ok(s.store >= 0);
  const T = L.lifetime;
  assert.ok(T.sales > 20, 'the run sold food');
  assert.equal(w.cents + ingredientValueCents(DEF, L) - start, T.revenueCents - T.cogsCents);
});

// ─── Upgrades ──────────────────────────────────────────────

test('kota upgrades: a second order per cook, and benches sell more full kotas and drinks', () => {
  const fryer = applyUpgrades(DEF, ENTRY, ['second_fryer']);
  assert.equal(fryer.kitchen.slotsPerCook, 2);
  assert.equal(DEF.kitchen.slotsPerCook, 1, 'the base definition is not changed');
  const both = applyUpgrades(DEF, ENTRY, ['second_fryer', 'outside_seating']);
  const worker = (d) => d.customers.roster.find(r => r.characterId === 'cus_construction_worker');
  assert.equal(worker(both).likes.kota_full, worker(DEF).likes.kota_full * 1.2);
  assert.equal(worker(both).likes.kota_quarter, worker(DEF).likes.kota_quarter);
  assert.equal(worker(DEF).likes.kota_full, 3);
  const facts = { ownsBusiness: true, upgradeIds: [], money: 1e6 };
  assert.equal(upgradeCheck(ENTRY, 'second_fryer', facts).ok, true);
  assert.equal(upgradeCheck(ENTRY, 'outside_seating', facts).reason, 'requires');
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} passed`);
if (passed !== results.length) process.exit(1);
