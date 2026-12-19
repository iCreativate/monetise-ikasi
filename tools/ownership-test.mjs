// Business ownership rules: new-game conditions, the marketplace figures,
// buying, setup and the business status model (src/business-registry.js,
// src/new-game-config.js, catalogue and plot config).
// Run: node tools/ownership-test.mjs

import assert from 'node:assert/strict';
import { NEW_GAME } from '../src/new-game-config.js';
import { BUSINESS_CATALOG } from '../src/business-catalog.js';
import { BUSINESSES, SPAZA_BUSINESS } from '../src/business-config.js';
import { TOWNSHIP_WORLD } from '../src/world-config.js';
import {
  getCatalogEntry, isPlayable, checkRequirements, opportunityState, purchasePrice, startupCost,
  businessPurchaseCheck, setupSteps, businessStatus, equipmentCheck, equipmentCost, plannedRunningCost,
} from '../src/business-registry.js';

let passed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push(`  ok   ${name}`); }
  catch (e) { results.push(`  FAIL ${name}\n       ${e.message}`); }
}

const SPAZA = getCatalogEntry('spaza_shop');
const plotOf = (entry) => TOWNSHIP_WORLD.plots.find(p => p.id === entry.location.plotId);
const SPAZA_PLOT = plotOf(SPAZA);

function buyFacts(entry, money, overrides = {}) {
  return {
    owned: false,
    plot: plotOf(entry),
    plotStatus: plotOf(entry)?.status,
    requirementsMet: checkRequirements(entry.unlock, { totalRevenue: 0, level: 1, owns: () => false }).met,
    money,
    ...overrides,
  };
}

function setupFacts(overrides = {}) {
  return { equipment: [], stockValue: 0, staff: [], ...overrides };
}

// ─── New game ────────────────────────────────────────────────

test('new game: R5,000 and nothing owned in the world config', () => {
  assert.equal(NEW_GAME.startCash, 5000);
  assert.ok(!('startCash' in SPAZA_BUSINESS), 'start cash is not tied to the spaza');
  assert.ok(!('openingStockBudget' in SPAZA_BUSINESS), 'no opening stock is bought for the player');
  assert.deepEqual(TOWNSHIP_WORLD.plots.filter(p => p.status === 'owned').map(p => p.id), [], 'no plot starts owned');
  assert.equal(SPAZA_PLOT.status, 'available');
});

test('the first business can be bought, equipped and stocked with new-game cash', () => {
  const total = startupCost(SPAZA, SPAZA_PLOT, 'available');
  assert.ok(total <= NEW_GAME.startCash, `startup ${total}`);
  // Money left for the first days of wages and rent.
  const daily = plannedRunningCost(SPAZA, SPAZA_BUSINESS);
  assert.ok(NEW_GAME.startCash - total >= daily * 3, `buffer ${NEW_GAME.startCash - total} vs ${daily}/day`);
});

// ─── Marketplace figures ─────────────────────────────────────

test('marketplace: every business has a price, equipment, stock minimum and estimates', () => {
  assert.deepEqual(BUSINESS_CATALOG.map(b => b.id), ['spaza_shop', 'kota_takeaway', 'barber_shop', 'car_wash', 'hair_salon']);
  for (const b of BUSINESS_CATALOG) {
    const plot = plotOf(b);
    assert.ok(plot && plot.price > 0, `${b.id} premises price`);
    assert.ok(b.equipment.length > 0 && equipmentCost(b) > 0, `${b.id} equipment`);
    for (const e of b.equipment) assert.ok(e.id && e.name && e.cost > 0, `${b.id}.${e.id}`);
    assert.ok(b.setup.minStockValue > 0, `${b.id} minimum stock`);
    assert.ok(b.operating.rentPerDay > 0, `${b.id} rent`);
    for (const k of ['customersPerDay', 'revenuePerDay']) {
      const [lo, hi] = b.estimates[k];
      assert.ok(lo > 0 && hi >= lo, `${b.id} ${k}`);
    }
    assert.ok(plannedRunningCost(b, BUSINESSES[b.playableDef]) > 0, `${b.id} running cost`);
  }
});

test('purchase price is the premises, nothing if the land is already owned', () => {
  assert.equal(purchasePrice(SPAZA_PLOT, 'available'), SPAZA_PLOT.price);
  assert.equal(purchasePrice(SPAZA_PLOT, 'owned'), 0);
  assert.equal(purchasePrice(null, 'available'), 0);
});

test('opportunity state: for sale, cannot afford, locked, coming soon, owned', () => {
  const facts = (money, owns = () => false) => ({
    totalRevenue: 0, level: 1, owns, money,
    plotStatus: (id) => TOWNSHIP_WORLD.plots.find(p => p.id === id)?.status,
    plot: (id) => TOWNSHIP_WORLD.plots.find(p => p.id === id),
  });
  assert.equal(opportunityState(SPAZA, facts(5000)).state, 'ready');
  assert.equal(opportunityState(SPAZA, facts(100)).state, 'cant_afford');
  assert.equal(opportunityState(SPAZA, facts(5000, id => id === 'spaza_shop')).state, 'owned');
  assert.equal(opportunityState(getCatalogEntry('kota_takeaway'), facts(99999)).state, 'coming_soon');
});

// ─── Buying ──────────────────────────────────────────────────

test('purchase succeeds when affordable and unlocked', () => {
  const r = businessPurchaseCheck(SPAZA, buyFacts(SPAZA, NEW_GAME.startCash));
  assert.deepEqual(r, { ok: true, price: SPAZA_PLOT.price });
});

test('purchase fails without enough cash and reports the shortfall', () => {
  const r = businessPurchaseCheck(SPAZA, buyFacts(SPAZA, 450));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'cant_afford');
  assert.equal(r.shortfall, SPAZA_PLOT.price - 450);
  assert.equal(businessPurchaseCheck(SPAZA, buyFacts(SPAZA, NaN)).reason, 'cant_afford');
});

test('a business cannot be bought twice', () => {
  const r = businessPurchaseCheck(SPAZA, buyFacts(SPAZA, 99999, { owned: true }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'owned');
});

test('locked and not-yet-playable businesses cannot be bought', () => {
  assert.equal(businessPurchaseCheck(SPAZA, buyFacts(SPAZA, 99999, { requirementsMet: false })).reason, 'locked');
  assert.equal(businessPurchaseCheck(SPAZA, buyFacts(SPAZA, 99999, { plotStatus: 'locked' })).reason, 'locked');
  for (const b of BUSINESS_CATALOG.filter(x => !isPlayable(x))) {
    assert.equal(businessPurchaseCheck(b, buyFacts(b, 1e9, { requirementsMet: true })).reason, 'not_playable', b.id);
  }
});

test('an allowed purchase never leaves cash below zero', () => {
  for (let money = 0; money <= 3000; money += 7.5) {
    const r = businessPurchaseCheck(SPAZA, buyFacts(SPAZA, money));
    if (r.ok) assert.ok(money - r.price >= 0, `money ${money}`);
    else assert.ok(money < SPAZA_PLOT.price, `refused at ${money}`);
  }
});

// ─── Setup and status ────────────────────────────────────────

test('setup steps: every item of equipment, the stock minimum and each staff role', () => {
  const s = setupSteps(SPAZA, SPAZA_BUSINESS, setupFacts());
  assert.deepEqual(s.steps.map(x => x.type), ['equipment', 'equipment', 'equipment', 'stock', 'staff']);
  assert.equal(s.done, 0);
  assert.equal(s.complete, false);
  const staff = s.steps.find(x => x.type === 'staff');
  assert.equal(staff.role, SPAZA_BUSINESS.assistant.roleKey);
});

test('status moves purchased → under setup → ready to open as setup is done', () => {
  const rec = { status: 'setup' };
  assert.equal(businessStatus(null, null), 'available');
  assert.equal(businessStatus(rec, setupSteps(SPAZA, SPAZA_BUSINESS, setupFacts())), 'purchased');
  assert.equal(businessStatus(rec, setupSteps(SPAZA, SPAZA_BUSINESS, setupFacts({ equipment: ['shelving'] }))), 'under_setup');
  const low = setupSteps(SPAZA, SPAZA_BUSINESS, setupFacts({
    equipment: SPAZA.equipment.map(e => e.id), stockValue: SPAZA.setup.minStockValue - 0.01,
    staff: [{ roleKey: SPAZA_BUSINESS.assistant.roleKey }],
  }));
  assert.equal(businessStatus(rec, low), 'under_setup', 'one cent short of the stock minimum');
  const full = setupSteps(SPAZA, SPAZA_BUSINESS, setupFacts({
    equipment: SPAZA.equipment.map(e => e.id), stockValue: SPAZA.setup.minStockValue,
    staff: [{ roleKey: SPAZA_BUSINESS.assistant.roleKey }],
  }));
  assert.equal(full.complete, true);
  assert.equal(businessStatus(rec, full), 'ready_to_open');
});

test('an opened business stays operational or closed whatever its stock', () => {
  const empty = setupSteps(SPAZA, SPAZA_BUSINESS, setupFacts({ equipment: SPAZA.equipment.map(e => e.id) }));
  assert.equal(businessStatus({ status: 'operational' }, empty), 'operational');
  assert.equal(businessStatus({ status: 'closed' }, empty), 'closed');
});

test('equipment: bought once, only for an owned business, only with the cash', () => {
  const base = { ownsBusiness: true, bought: [], money: 1000 };
  assert.equal(equipmentCheck(SPAZA, 'shelving', base).ok, true);
  assert.equal(equipmentCheck(SPAZA, 'shelving', { ...base, bought: ['shelving'] }).reason, 'owned');
  assert.equal(equipmentCheck(SPAZA, 'shelving', { ...base, ownsBusiness: false }).reason, 'not_owned_business');
  assert.equal(equipmentCheck(SPAZA, 'gold_till', base).reason, 'unknown');
  const fridge = SPAZA.equipment.find(e => e.id === 'drinks_fridge');
  const r = equipmentCheck(SPAZA, 'drinks_fridge', { ...base, money: fridge.cost - 1 });
  assert.equal(r.reason, 'cant_afford');
  assert.equal(r.shortfall, 1);
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
