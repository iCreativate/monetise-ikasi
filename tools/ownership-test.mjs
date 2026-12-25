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
  premisesLevels, premisesLevel, applyPremises, premisesUpkeepPerDay, premisesUpgradeCheck,
} from '../src/business-registry.js';
import { INTERIOR_THEMES } from '../src/interior-config.js';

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

test('new game: R20,000 and nothing owned in the world config', () => {
  assert.equal(NEW_GAME.startCash, 20000);
  assert.ok(!('startCash' in SPAZA_BUSINESS), 'start cash is not tied to the spaza');
  assert.ok(!('openingStockBudget' in SPAZA_BUSINESS), 'no opening stock is bought for the player');
  assert.deepEqual(TOWNSHIP_WORLD.plots.filter(p => p.status === 'owned').map(p => p.id), [], 'no plot starts owned');
  assert.equal(SPAZA_PLOT.status, 'available');
});

test('starting businesses fit R20,000 individually with working capital, but not both at once', () => {
  const BARBER = getCatalogEntry('barber_shop');
  const BARBER_PLOT = plotOf(BARBER);
  const spazaTotal = startupCost(SPAZA, SPAZA_PLOT, 'available');
  const barberTotal = startupCost(BARBER, BARBER_PLOT, 'available');
  assert.ok(spazaTotal <= NEW_GAME.startCash, `spaza startup ${spazaTotal}`);
  assert.ok(barberTotal <= NEW_GAME.startCash, `barber startup ${barberTotal}`);
  assert.ok(spazaTotal + barberTotal > NEW_GAME.startCash, `both ${spazaTotal + barberTotal} must exceed R20,000`);
  // Money left for the first days of wages and rent.
  const daily = plannedRunningCost(SPAZA, SPAZA_BUSINESS);
  assert.ok(NEW_GAME.startCash - spazaTotal >= daily * 3, `buffer ${NEW_GAME.startCash - spazaTotal} vs ${daily}/day`);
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
  assert.equal(opportunityState(SPAZA, facts(20000)).state, 'ready');
  assert.equal(opportunityState(SPAZA, facts(100)).state, 'cant_afford');
  assert.equal(opportunityState(SPAZA, facts(20000, id => id === 'spaza_shop')).state, 'owned');
  assert.equal(opportunityState(getCatalogEntry('barber_shop'), facts(20000)).state, 'ready');
  assert.equal(opportunityState(getCatalogEntry('kota_takeaway'), facts(99999)).state, 'locked');
  assert.equal(opportunityState(getCatalogEntry('car_wash'), facts(99999)).state, 'coming_soon');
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

// ─── Premises levels ─────────────────────────────────────────

const LEVELS = premisesLevels(SPAZA);
const layouts = () => TOWNSHIP_WORLD.plan.premisesLayouts;

test('spaza premises: counter service at levels 1–2, walk-in from level 3', () => {
  assert.deepEqual(LEVELS.map(p => p.level), [1, 2, 3, 4, 5]);
  assert.deepEqual(LEVELS.map(p => p.access), ['counter', 'counter', 'walk_in', 'walk_in', 'walk_in']);
  assert.equal(LEVELS[0].cost, 0, 'level 1 comes with the purchase');
  for (const p of LEVELS.slice(1)) assert.ok(p.cost > 0 && p.requires?.businessRevenue > 0 && p.requires?.daysTrading > 0, `level ${p.level}`);
});

test('every premises layout exists and its theme matches the access', () => {
  for (const p of LEVELS) {
    const lay = layouts()[p.layout];
    assert.ok(lay, `layout ${p.layout}`);
    const theme = INTERIOR_THEMES[lay.theme];
    assert.ok(theme, `theme ${lay.theme}`);
    if (p.access === 'counter') assert.equal((theme.browseTiles || []).length, 0, `${p.level}: no aisles at a counter`);
    else assert.ok((theme.browseTiles || []).length > 0, `${p.level}: aisles to walk`);
  }
});

test('premises effects replace, not stack, and never shrink the shop', () => {
  const base = SPAZA_BUSINESS;
  const first = applyPremises(base, premisesLevel(SPAZA, 1));
  assert.deepEqual(first.products, base.products.filter(p => !p.minLevel), 'level 1 sells the level-1 range');
  assert.deepEqual(first.allProducts, base.products);
  let prevCap = 0;
  for (const p of LEVELS) {
    const def = applyPremises(base, p);
    const cap = def.products.reduce((s, x) => s + x.shelfCap, 0);
    assert.ok(cap >= prevCap, `level ${p.level} shelf space`);
    prevCap = cap;
    assert.equal(def.premises.level, p.level);
    assert.equal(def.premises.access, p.access);
  }
  assert.equal(applyPremises(base, premisesLevel(SPAZA, 5)).customers.perDay, base.customers.perDay * LEVELS[4].effects.trafficMult);
  assert.equal(premisesUpkeepPerDay(SPAZA, 1), 0);
  assert.ok(premisesUpkeepPerDay(SPAZA, 5) > premisesUpkeepPerDay(SPAZA, 3));
  assert.equal(premisesLevel(SPAZA, 42).level, 1, 'unknown level is level 1');
});

test('premises upgrade: one level at a time, only once open, earned and paid for', () => {
  // A business that has done everything a lot: every milestone is met.
  const big = {
    revenue: 1e9, served: 1e9, daysTrading: 1e9, profitableDays: 1e9, staff: 99,
    fittings: [...SPAZA.upgrades, ...getCatalogEntry('kota_takeaway').upgrades, ...getCatalogEntry('barber_shop').upgrades].map(u => u.id),
    recentNetCents: n => ({ days: n, avgCents: 10000 }),
  };
  const facts = (revenue = 1e9) => ({ totalRevenue: 0, level: 1, owns: () => true, business: { ...big, revenue } });
  const rec = { level: 1, openedDay: 2 };
  const next = LEVELS[1];
  assert.equal(premisesUpgradeCheck(SPAZA, { record: null, money: 1e9, facts: facts() }).reason, 'not_owned_business');
  assert.equal(premisesUpgradeCheck(SPAZA, { record: { ...rec, openedDay: null }, money: 1e9, facts: facts() }).reason, 'not_opened');
  assert.equal(premisesUpgradeCheck(SPAZA, { record: rec, money: 1e9, facts: facts(next.requires.businessRevenue - 1) }).reason, 'locked');
  const poor = premisesUpgradeCheck(SPAZA, { record: rec, money: next.cost - 1, facts: facts() });
  assert.equal(poor.reason, 'cant_afford');
  assert.equal(poor.shortfall, 1);
  const ok = premisesUpgradeCheck(SPAZA, { record: rec, money: next.cost, facts: facts(next.requires.businessRevenue) });
  assert.equal(ok.ok, true);
  assert.equal(ok.next.level, 2);
  assert.equal(premisesUpgradeCheck(SPAZA, { record: { ...rec, level: 5 }, money: 1e9, facts: facts(1e9) }).reason, 'max_level');
  const kota = getCatalogEntry('kota_takeaway');
  assert.equal(premisesUpgradeCheck(kota, { record: rec, money: 1e9, facts: facts(1e9) }).next.stage, 'food_joint');
  assert.equal(premisesUpgradeCheck(kota, { record: { ...rec, level: 2 }, money: 1e9, facts: facts(1e9) }).next.stage, 'mini_restaurant');
  assert.equal(premisesUpgradeCheck(kota, { record: { ...rec, level: 3 }, money: 1e9, facts: facts(1e9) }).next.stage, 'full_restaurant');
  assert.equal(premisesUpgradeCheck(kota, { record: { ...rec, level: 4 }, money: 1e9, facts: facts(1e9) }).next.stage, 'franchise');
  assert.equal(premisesUpgradeCheck(kota, { record: { ...rec, level: 5 }, money: 1e9, facts: facts(1e9) }).reason, 'max_level');
  const barber = getCatalogEntry('barber_shop');
  assert.equal(premisesUpgradeCheck(barber, { record: rec, money: 1e9, facts: facts(1e9) }).next.stage, 'barber_reception');
  assert.equal(premisesUpgradeCheck(barber, { record: { ...rec, level: 2 }, money: 1e9, facts: facts(1e9) }).next.stage, 'barber_lounge');
  assert.equal(premisesUpgradeCheck(barber, { record: { ...rec, level: 3 }, money: 1e9, facts: facts(1e9) }).reason, 'max_level');
  // Car wash and salon growth stages are configuration only: not playable,
  // so they can never be owned or upgraded in the current game.
  for (const id of ['car_wash', 'hair_salon']) {
    const entry = getCatalogEntry(id);
    assert.ok(!isPlayable(entry), `${id} is not playable`);
    assert.ok(premisesLevels(entry).length >= 3, `${id} has growth stages`);
    assert.equal(premisesUpgradeCheck(entry, { record: null, money: 1e9, facts: facts() }).reason, 'not_owned_business');
  }
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
