#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Growth rules test
// ═══════════════════════════════════════════════════════════════
// Pure checks for premises levels unlocking real items and capacity, and
// for the growth preview and estimate (docs/GROWTH.md).
// Run: node tools/growth-test.mjs

import assert from 'node:assert/strict';
import { BUSINESSES } from '../src/business-config.js';
import {
  getCatalogEntry, applyPremises, premisesLevel, premisesLevels, growthPreview, growthEstimate, fittingFacts,
} from '../src/business-registry.js';
import { createLedger, inventoryValueCents } from '../src/inventory.js';
import { createFoodLedger, chooseFoodOrder } from '../src/kitchen.js';
import { normaliseBusiness, normaliseFoodLedger } from '../src/save-format.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

const spaza = getCatalogEntry('spaza_shop');
const kota = getCatalogEntry('kota_takeaway');
const SPAZA = BUSINESSES[spaza.playableDef];
const KOTA = BUSINESSES[kota.playableDef];
const at = (entry, base, level) => applyPremises(base, premisesLevel(entry, level));

test('spaza product categories unlock with the premises', () => {
  const ids = level => at(spaza, SPAZA, level).products.map(p => p.id);
  assert.ok(!ids(1).includes('maize_meal') && !ids(1).includes('toiletries'));
  assert.ok(ids(2).includes('maize_meal') && ids(2).includes('canned_fish') && !ids(2).includes('toiletries'));
  assert.ok(ids(3).includes('toiletries') && ids(3).includes('nappies') && !ids(3).includes('vegetables'));
  assert.ok(ids(5).includes('vegetables') && ids(5).includes('frozen_chicken'));
  assert.equal(ids(5).length, SPAZA.products.length, 'everything at the supermarket');
  for (let l = 1; l < 5; l++) assert.ok(ids(l + 1).length >= ids(l).length, `level ${l + 1} keeps level ${l}'s products`);
});

test('kota menu and ingredients grow with the stage', () => {
  const menu = level => at(kota, KOTA, level).menu.map(m => m.id);
  assert.ok(!menu(1).includes('double_russian'));
  assert.ok(menu(2).includes('double_russian') && !menu(2).includes('wings_chips'));
  assert.ok(menu(3).includes('wings_chips'));
  assert.ok(menu(4).includes('family_platter'));
  assert.ok(menu(5).includes('delivery_combo'));
  const ings = level => at(kota, KOTA, level).ingredients.map(g => g.id);
  assert.ok(!ings(2).includes('chicken_wing') && ings(3).includes('chicken_wing'));
  for (const level of [1, 2, 3, 4, 5]) {
    const def = at(kota, KOTA, level);
    for (const m of def.menu) {
      for (const gid of Object.keys(m.recipe)) assert.ok(def.ingredients.some(g => g.id === gid), `${m.id} at level ${level}: ${gid} on hand`);
    }
  }
});

test('ledgers keep an entry for every item, so unlocking needs no migration', () => {
  const def1 = at(spaza, SPAZA, 1);
  const L = createLedger(def1);
  for (const p of SPAZA.products) assert.ok(L.products[p.id], p.id);
  assert.equal(inventoryValueCents(SPAZA, L), 0, 'base definition can value the ledger');
  const saved = normaliseBusiness(def1, JSON.parse(JSON.stringify(L)));
  assert.ok(saved.products.vegetables, 'a saved level-1 ledger keeps the supermarket items');
  const F = createFoodLedger(at(kota, KOTA, 1));
  assert.ok(F.ingredients.chicken_wing && F.menu.family_platter);
  const back = normaliseFoodLedger(at(kota, KOTA, 1), 'kota_takeaway', JSON.parse(JSON.stringify(F)));
  assert.ok(back.ingredients.chicken_wing && back.menu.delivery_combo);
});

test('customers order new dishes by their appeal', () => {
  const def = at(kota, KOTA, 3);
  const L = createFoodLedger(def);
  for (const g of def.ingredients) L.ingredients[g.id].store = 50;
  let wings = 0;
  for (let i = 0; i < 200; i++) {
    const r = chooseFoodOrder(def, L, { likes: { kota_quarter: 1 }, budgetCents: 100000, count: 1, available: def.menu.map(m => m.id) });
    if (r.items.some(x => x.id === 'wings_chips')) wings++;
  }
  assert.ok(wings > 20, `wings ordered ${wings} times in 200`);
  const r = chooseFoodOrder(at(kota, KOTA, 1), createFoodLedger(at(kota, KOTA, 1)), {
    likes: { kota_quarter: 1 }, budgetCents: 100000, count: 1, available: ['wings_chips'],
  });
  assert.equal(r.items.length, 0, 'a locked dish is never ordered');
});

test('the spaza preview shows real capacity changes level by level', () => {
  const owned = ['counter_till', 'drinks_fridge'];
  const levels = growthPreview(spaza, SPAZA, { level: 1, owned });
  assert.equal(levels.length, premisesLevels(spaza).length);
  assert.deepEqual(levels.map(l => l.state), ['current', 'next', 'later', 'later', 'later']);
  const [now, l2, l3, l4, l5] = levels;
  assert.ok(l2.change.perDay > 0 && l2.change.stockCap > 0 && l2.change.shelfCap > 0);
  assert.deepEqual(l2.change.newItems, ['Maize meal 2.5 kg', 'Pilchards tin']);
  assert.equal(l3.access, 'walk_in', 'the mini supermarket lets shoppers inside');
  assert.ok(l4.change.maxInside > 0 && l5.maxInside > l4.maxInside, 'more shoppers inside at once');
  const posts = st => st.find(x => x.key === 'staff_post').capacity;
  assert.equal(posts(now.stations), 2);
  assert.equal(posts(l3.stations), 3);
  assert.equal(posts(l5.stations), 4);
  assert.equal(l5.change.stations.find(x => x.key === 'till').capacity, 2, 'supermarket adds a second till');
  assert.ok(l2.roles.includes('Supervisor'), 'the bigger spaza opens the supervisor job');
  assert.equal(l5.change.upkeepPerDay, l5.upkeepPerDay - now.upkeepPerDay);
});

test('the kota preview: restaurant stages add stations, seats and dishes', () => {
  const levels = growthPreview(kota, KOTA, { level: 2, owned: ['deep_fryer', 'griddle', 'drinks_fridge'] });
  assert.deepEqual(levels.map(l => l.state), ['done', 'current', 'next', 'later', 'later']);
  const l3 = levels[2];
  assert.ok(l3.change.perDay > 0 && l3.change.maxVisitors > 0);
  assert.ok(l3.change.newItems.includes('Chicken wings and chips'));
  assert.ok(l3.change.stations.some(st => st.key === 'cook_line'), 'a larger kitchen adds a cooking station');
  assert.ok(l3.roles.length > 0, 'new restaurant jobs');
});

test('fittings report the places and jobs they add', () => {
  const till = fittingFacts(spaza, 'counter_till');
  assert.deepEqual(till.stations.map(s => s.key), ['till']);
  assert.ok(till.roles.includes('Cashier'));
  const fryer = fittingFacts(kota, 'second_fryer');
  assert.ok(fryer.stations.some(s => s.key === 'cook_line'));
});

test('the estimate needs trading days and is not a guarantee', () => {
  const now = { perDay: 20, upkeepPerDay: 0, cost: 0 };
  const next = { perDay: 30, upkeepPerDay: 10, cost: 5000 };
  assert.equal(growthEstimate([{ grossCents: 1000 }], now, next).enough, false);
  const rows = Array.from({ length: 7 }, () => ({ grossCents: 40000, netCents: 10000 }));
  const e = growthEstimate(rows, now, next);
  assert.equal(e.extraGrossCents, 20000);
  assert.equal(e.extraCostCents, 1000);
  assert.equal(e.extraNetCents, 19000);
  assert.equal(e.paybackDays, Math.ceil(500000 / 19000));
  const weak = growthEstimate(rows.map(() => ({ grossCents: 1000, netCents: -500 })), now, { ...next, upkeepPerDay: 50 });
  assert.equal(weak.paybackDays, null, 'no payback when the extra cost is not covered');
});

console.log(`\ngrowth-test: ${passed} passed`);
