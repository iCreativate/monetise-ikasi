// Unit tests for equipment wear, servicing and save v9 (src/maintenance.js).
// Run: node tools/maintenance-test.mjs

import assert from 'node:assert/strict';
import {
  wearOf, clampCondition, wearDay, conditionStatus, slowFactor, serviceCostCents,
} from '../src/maintenance.js';
import { MAINTENANCE, BUSINESSES } from '../src/business-config.js';
import { BUSINESS_CATALOG } from '../src/business-catalog.js';
import { createLedger, closeDay, emptyCosts, CHARGED_LINES, COST_LINES } from '../src/inventory.js';
import { createFoodLedger, closeFoodDay } from '../src/kitchen.js';
import { SAVE_VERSION, migrate, normaliseEmpire, normaliseBusiness, normaliseFoodLedger } from '../src/save-format.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

const spazaCat = BUSINESS_CATALOG.find(b => b.id === 'spaza_shop');
const kotaCat = BUSINESS_CATALOG.find(b => b.id === 'kota_takeaway');
const spazaDef = BUSINESSES.spaza_shop;
const kotaDef = BUSINESSES.kota_takeaway;

test('clampCondition bounds 0..100 and defaults missing to 100', () => {
  assert.equal(clampCondition(undefined), 100);
  assert.equal(clampCondition(null), 100);
  assert.equal(clampCondition(NaN), 100);
  assert.equal(clampCondition(-12), 0);
  assert.equal(clampCondition(145), 100);
  assert.equal(clampCondition(62.5), 62.5);
});

test('wearOf reads catalog wear and falls back cleanly', () => {
  const fridge = spazaCat.equipment.find(e => e.id === 'drinks_fridge');
  const w = wearOf(fridge);
  assert.equal(w.perDay, 2);
  assert.equal(w.perSale, 0);
  assert.equal(w.callOut, 80);
  assert.equal(w.perPoint, 2);
  assert.equal(w.slows, null);

  const fallback = wearOf({ id: 'custom', cost: 2000 });
  assert.equal(fallback.perDay, MAINTENANCE.defaults.perDay);
  assert.equal(fallback.perSale, MAINTENANCE.defaults.perSale);
  assert.equal(fallback.callOut, 40);
  assert.ok(fallback.perPoint > 0);
});

test('wearDay reduces condition by perDay + perSale * sales and floors at 0', () => {
  const till = wearOf(spazaCat.equipment.find(e => e.id === 'counter_till'));
  // perDay 1.2 + perSale 0.08 * 25 = 3.2
  assert.equal(wearDay(100, till, 25), 96.8);
  assert.equal(wearDay(1, till, 25), 0);
  assert.equal(wearDay(80, till, 0), 78.8);
});

test('conditionStatus classifies good, worn and broken', () => {
  assert.equal(conditionStatus(100), 'good');
  assert.equal(conditionStatus(MAINTENANCE.wornBelow), 'good');
  assert.equal(conditionStatus(MAINTENANCE.wornBelow - 0.1), 'worn');
  assert.equal(conditionStatus(1), 'worn');
  assert.equal(conditionStatus(0), 'broken');
});

test('slowFactor is 1 when good, linear up to slowAtZero when worn, brokenSlow at 0', () => {
  assert.equal(slowFactor(100), 1);
  assert.equal(slowFactor(MAINTENANCE.wornBelow), 1);
  const mid = slowFactor(MAINTENANCE.wornBelow / 2);
  assert.ok(mid > 1 && mid < MAINTENANCE.slowAtZero, `mid=${mid}`);
  assert.equal(slowFactor(0), MAINTENANCE.brokenSlow);
});

test('serviceCostCents is 0 at 100 and scales linearly with wear', () => {
  const fryer = wearOf(kotaCat.equipment.find(e => e.id === 'deep_fryer'));
  assert.equal(serviceCostCents(100, fryer), 0);
  // callOut 120 + perPoint 3 * 50 = R270 = 27000c
  assert.equal(serviceCostCents(50, fryer), 27000);
  // At 0: 120 + 300 = R420 = 42000c
  assert.equal(serviceCostCents(0, fryer), 42000);
});

test('COST_LINES includes maintenanceCents; CHARGED_LINES does not', () => {
  assert.ok(COST_LINES.includes('maintenanceCents'));
  assert.ok(!CHARGED_LINES.includes('maintenanceCents'));
});

test('closeDay books today.maintenanceCents into expenses, yesterday and lifetime stats', () => {
  const L = createLedger(spazaDef);
  L.stats = { expensesCents: 0, costs: emptyCosts() };
  L.today.revenueCents = 50000;
  L.today.cogsCents = 20000;
  L.today.maintenanceCents = 15000;
  const charged = { wagesCents: 6000, rentCents: 1500, utilitiesCents: 2000, upkeepCents: 0 };
  const y = closeDay(L, charged, { day: 3, keep: 30 });
  assert.equal(y.costs.maintenanceCents, 15000);
  assert.equal(y.expensesCents, 6000 + 1500 + 2000 + 15000);
  assert.equal(y.netCents, 30000 - y.expensesCents);
  assert.equal(L.stats.costs.maintenanceCents, 15000);
  assert.equal(L.history[0].maintenanceCents, 15000);
  assert.equal(L.today.maintenanceCents, 0);
});

test('closeFoodDay books today.maintenanceCents into expenses and history', () => {
  const L = createFoodLedger(kotaDef);
  L.stats = { expensesCents: 0, costs: emptyCosts() };
  L.today.revenueCents = 40000;
  L.today.cogsCents = 12000;
  L.today.maintenanceCents = 27000;
  const y = closeFoodDay(L, { wagesCents: 13000, rentCents: 3500, utilitiesCents: 2500, upkeepCents: 0 }, { day: 4, keep: 30 });
  assert.equal(y.costs.maintenanceCents, 27000);
  assert.equal(y.expensesCents, 13000 + 3500 + 2500 + 27000);
  assert.equal(L.stats.costs.maintenanceCents, 27000);
  assert.equal(L.history[0].maintenanceCents, 27000);
  assert.equal(L.today.maintenanceCents, 0);
});

test('spaza cold drinks and Kota menu items declare equipment needs', () => {
  const drink = spazaDef.products.find(p => p.id === 'soft_drink');
  const milk = spazaDef.products.find(p => p.id === 'milk');
  assert.deepEqual(drink.needs, ['drinks_fridge']);
  assert.deepEqual(milk.needs, ['drinks_fridge']);
  assert.ok(kotaDef.menu.some(m => (m.needs || []).includes('deep_fryer')));
  assert.ok(kotaDef.menu.some(m => (m.needs || []).includes('griddle')));
});

test('save v8 migrates to v10 with condition maps and clamps invalid values', () => {
  assert.equal(SAVE_VERSION, 10);
  const v8 = {
    version: 8,
    empire: {
      businesses: {
        spaza_shop: { owned: true, status: 'operational', equipment: ['shelving', 'drinks_fridge'] },
      },
    },
  };
  const migrated = migrate(v8, 8);
  assert.deepEqual(migrated.empire.businesses.spaza_shop.condition, {});

  const cleaned = normaliseEmpire({
    businesses: {
      spaza_shop: {
        owned: true,
        status: 'operational',
        equipment: ['shelving', 'drinks_fridge'],
        upgrades: [],
        condition: { shelving: 42.5, drinks_fridge: -10, unknown_item: 50 },
      },
    },
  });
  assert.deepEqual(cleaned.businesses.spaza_shop.condition, { shelving: 42.5, drinks_fridge: 0 });
});

test('maintenanceCents round-trips through normaliseBusiness and normaliseFoodLedger', () => {
  const L = createLedger(spazaDef);
  L.today.maintenanceCents = 8500;
  closeDay(L, emptyCosts(), { day: 1, keep: 30 });
  const round = normaliseBusiness(spazaDef, JSON.parse(JSON.stringify(L)));
  assert.equal(round.yesterday.costs.maintenanceCents, 8500);
  assert.equal(round.history[0].maintenanceCents, 8500);

  const K = createFoodLedger(kotaDef);
  K.stats = { expensesCents: 0, costs: emptyCosts() };
  K.today.maintenanceCents = 12000;
  closeFoodDay(K, emptyCosts(), { day: 1, keep: 30 });
  const kRound = normaliseFoodLedger(kotaDef, 'kota_takeaway', JSON.parse(JSON.stringify(K)));
  assert.equal(kRound.yesterday.costs.maintenanceCents, 12000);
  assert.equal(kRound.history[0].maintenanceCents, 12000);
  assert.equal(kRound.stats.costs.maintenanceCents, 12000);
});

console.log(`\n${passed} maintenance tests passed.`);
