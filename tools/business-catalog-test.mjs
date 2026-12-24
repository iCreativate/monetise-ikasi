// Business catalogue and registry tests: the catalogue is checked against
// the real asset library (characters.json, township.json, files on disk)
// and the registry rules are exercised without the game running.
// Run: node tools/business-catalog-test.mjs

import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { BUSINESS_CATALOG, SUPPORTED_UPGRADE_EFFECTS, MISSING_SYSTEM_TEXT } from '../src/business-catalog.js';
import { BUSINESSES, SPAZA_BUSINESS } from '../src/business-config.js';
import { BUSINESS_CAST } from '../src/character-config.js';
import { TOWNSHIP_WORLD } from '../src/world-config.js';
import {
  getCatalog, isPlayable, applyUpgrades, upgradeUpkeepPerDay, upgradeCheck, checkRequirements,
  opportunityState, plotPurchaseCheck, businessForPlot, hiringSlots, staffRoles, equipmentCost,
} from '../src/business-registry.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const CHARACTERS = readJson('assets/characters/characters.json').characters;
const TOWNSHIP = readJson('assets/world/township/township.json');

let passed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push(`  ok   ${name}`); }
  catch (e) { results.push(`  FAIL ${name}\n       ${e.message}`); }
}

const APPROVED_ORDER = ['spaza_shop', 'kota_takeaway', 'barber_shop', 'car_wash', 'hair_salon'];
const byId = (id) => BUSINESS_CATALOG.find(b => b.id === id);
const plotById = (id) => TOWNSHIP_WORLD.plots.find(p => p.id === id);

// ─── Catalogue structure ───────────────────────────────────

test('businesses follow the approved order', () => {
  assert.deepEqual(getCatalog().map(b => b.id), APPROVED_ORDER);
  assert.deepEqual(getCatalog().map(b => b.order), [1, 2, 3, 4, 5]);
});

const PLAYABLE = ['spaza_shop', 'kota_takeaway', 'barber_shop'];

test('the spaza, kota shop and barber are playable; the rest are configuration only', () => {
  for (const b of BUSINESS_CATALOG) {
    if (PLAYABLE.includes(b.id)) {
      assert.ok(isPlayable(b), b.id);
      assert.equal(BUSINESSES[b.playableDef].id, b.id);
      assert.deepEqual(b.missingSystems, []);
    } else {
      assert.equal(b.status, 'planned', b.id);
      assert.equal(b.playableDef, null, b.id);
      assert.ok(!isPlayable(b), b.id);
      assert.ok(b.missingSystems.length > 0, `${b.id} lists what it is waiting for`);
      for (const m of b.missingSystems) assert.ok(MISSING_SYSTEM_TEXT[m], `${b.id}: ${m} has text`);
    }
  }
});

test('starting choices are unlocked on day 1; later businesses require progression', () => {
  // Spaza and Barber are Day-1 starting choices; Kota, Car Wash and Hair Salon
  // require growing revenue and levels.
  assert.deepEqual(byId('spaza_shop').unlock, {});
  assert.deepEqual(byId('barber_shop').unlock, {});
  assert.ok(byId('kota_takeaway').unlock.totalRevenue > 0);
  assert.ok(byId('car_wash').unlock.totalRevenue > byId('kota_takeaway').unlock.totalRevenue);
  assert.ok(byId('hair_salon').unlock.totalRevenue > byId('car_wash').unlock.totalRevenue);
});

test('every business has its own plot that exists in the world', () => {
  const plots = BUSINESS_CATALOG.map(b => b.location.plotId);
  assert.equal(new Set(plots).size, plots.length, 'no shared plots');
  for (const b of BUSINESS_CATALOG) {
    const plot = plotById(b.location.plotId);
    assert.ok(plot, `${b.id}: plot ${b.location.plotId}`);
    if (b.id !== 'spaza_shop') assert.ok(plot.price > 0, `${b.id}: plot has a price`);
    if (plot.unlock?.totalRevenue) {
      assert.ok(plot.unlock.totalRevenue <= b.unlock.totalRevenue, `${b.id}: land unlocks no later than the business`);
    }
    assert.equal(businessForPlot(plot.id), b);
  }
});

test('future businesses carry their own products or services, staff, customers, costs and upgrades', () => {
  for (const b of BUSINESS_CATALOG.filter(x => x.status === 'planned')) {
    const offers = b.model === 'food' ? b.products : b.services;
    assert.ok(offers?.length, `${b.id}: offers`);
    assert.ok(b.equipment?.length && equipmentCost(b) > 0, `${b.id}: equipment`);
    assert.ok(b.employees?.length, `${b.id}: employees`);
    assert.ok(b.customers?.types?.length, `${b.id}: customer types`);
    assert.ok(b.operating?.utilitiesPerDay >= 0, `${b.id}: operating costs`);
    assert.ok(b.upgrades?.length, `${b.id}: upgrade path`);
  }
});

test('every product or service costs less to make than it sells for', () => {
  for (const b of BUSINESS_CATALOG.filter(x => x.status === 'planned')) {
    const stock = Object.fromEntries((b.ingredients || b.consumables).map(s => [s.id, s]));
    for (const o of b.products || b.services) {
      const uses = o.recipe || o.consumables;
      let cost = 0;
      for (const [id, n] of Object.entries(uses)) {
        assert.ok(stock[id], `${b.id}/${o.id}: stock item ${id} is defined`);
        cost += stock[id].unitCost * n;
      }
      assert.ok(o.price > cost, `${b.id}/${o.id}: R${o.price} > R${cost.toFixed(2)}`);
    }
  }
});

test('upgrade paths are well formed; playable upgrades use only supported effects', () => {
  for (const b of BUSINESS_CATALOG) {
    const seen = [];
    for (const u of b.upgrades) {
      assert.ok(!seen.includes(u.id), `${b.id}/${u.id} unique`);
      assert.ok(u.cost > 0 && u.title && u.text, `${b.id}/${u.id} cost and copy`);
      if (u.requires) assert.ok(seen.includes(u.requires), `${b.id}/${u.id} requires an earlier upgrade`);
      if (isPlayable(b)) {
        for (const k of Object.keys(u.effects)) assert.ok(SUPPORTED_UPGRADE_EFFECTS.includes(k), `${b.id}/${u.id}: ${k}`);
        for (const map of [u.effects.shelfCapMult, u.effects.demandMult]) {
          const items = BUSINESSES[b.playableDef].products || BUSINESSES[b.playableDef].menu;
          for (const pid of Object.keys(map || {})) assert.ok(items.some(p => p.id === pid), `${u.id}: product ${pid}`);
        }
      }
      seen.push(u.id);
    }
  }
});

// ─── Asset references ──────────────────────────────────────

test('staff and customer characters exist with the states they need', () => {
  for (const b of BUSINESS_CATALOG) {
    const def = BUSINESSES[b.playableDef];
    for (const r of staffRoles(b)) {
      // Every role takes places at workstations the business defines.
      assert.ok(r.stations?.length, `${b.id}/${r.role}: has stations`);
      for (const k of r.stations) assert.ok(b.workstations?.[k], `${b.id}/${r.role}: workstation ${k}`);
      assert.ok(r.does, `${b.id}/${r.role}: says what they do`);
      const cast = def?.staff?.[r.role]?.cast;
      if (cast) {
        // Posted at a station, so a static pose is enough.
        assert.ok(def.staff[r.role].station, `${b.id}/${r.role}: a cast role has a station`);
        for (const m of cast) assert.ok(CHARACTERS[m.characterId]?.states?.static, `${b.id}: ${m.characterId} has static`);
        continue;
      }
      // Roles reuse the business's walking employee art (no new art is invented).
      const c = CHARACTERS[r.characterId];
      assert.ok(c, `${b.id}: ${r.characterId} exists`);
      for (const s of ['walk', 'idle']) assert.ok(c.states?.[s], `${r.characterId} has ${s}`);
      if (b.id !== 'spaza_shop') assert.equal(BUSINESS_CAST[b.id].employee, r.characterId, `${b.id}: matches the cast`);
      if (def) assert.ok(def.staff?.[r.role], `${b.id}/${r.role}: playable role has staff settings`);
    }
    for (const [k, w] of Object.entries(b.workstations || {})) {
      assert.ok(w.name, `${b.id}/${k}: named`);
      const fittings = [...(b.equipment || []), ...(b.upgrades || [])].map(x => x.id);
      for (const id of Object.keys(w.from || {})) assert.ok(fittings.includes(id), `${b.id}/${k}: ${id} is a fitting`);
      for (const lv of Object.keys(w.byLevel || {})) assert.ok((b.premises || []).some(p => p.level === Number(lv)), `${b.id}/${k}: level ${lv}`);
    }
    const types = b.customers?.types || def.customers.roster;
    for (const t of types) {
      assert.ok(CHARACTERS[t.characterId]?.states?.walk, `${b.id}: customer ${t.characterId} can walk`);
      if (b.id !== 'spaza_shop') assert.ok(t.characterId in BUSINESS_CAST[b.id].customers, `${b.id}: ${t.characterId} is in the cast`);
    }
    for (const t of def?.customers?.staticRoster || []) {
      assert.ok(CHARACTERS[t.characterId]?.states?.static, `${b.id}: static customer ${t.characterId} has static`);
    }
  }
});

test('building and icon art claims match the files', () => {
  for (const b of BUSINESS_CATALOG) {
    const bld = b.assets.building;
    if (bld.status === 'ready') {
      const entry = TOWNSHIP.buildings[bld.sprite];
      assert.ok(entry, `${b.id}: ${bld.sprite} in township.json`);
      assert.ok(existsSync(join(ROOT, 'assets/world/township', entry.image)), `${b.id}: ${entry.image} on disk`);
      assert.ok(existsSync(join(ROOT, 'assets/world/township', entry.imageSmall)), `${b.id}: ${entry.imageSmall} preview on disk`);
    } else {
      assert.ok(['blocked', 'missing'].includes(bld.status), `${b.id}: status`);
      assert.equal(bld.sprite, null, `${b.id}: no sprite id while ${bld.status}`);
      assert.ok(bld.note, `${b.id}: says why`);
    }
    assert.ok(existsSync(join(ROOT, b.assets.icon)), `${b.id}: ${b.assets.icon}`);
  }
});

// ─── Registry rules ────────────────────────────────────────

const SPAZA = byId('spaza_shop');

test('upgrades change the live definition without touching the base', () => {
  const before = JSON.stringify(SPAZA_BUSINESS);
  assert.equal(applyUpgrades(SPAZA_BUSINESS, SPAZA, []), SPAZA_BUSINESS);
  const racks = applyUpgrades(SPAZA_BUSINESS, SPAZA, ['storeroom_racks']);
  const bread0 = SPAZA_BUSINESS.products.find(p => p.id === 'bread');
  assert.equal(racks.products.find(p => p.id === 'bread').storeCap, Math.round(bread0.storeCap * 1.5));
  const both = applyUpgrades(SPAZA_BUSINESS, SPAZA, ['storeroom_racks', 'second_fridge']);
  const drink0 = SPAZA_BUSINESS.products.find(p => p.id === 'soft_drink');
  const drink = both.products.find(p => p.id === 'soft_drink');
  assert.equal(drink.shelfCap, drink0.shelfCap * 2);
  assert.ok(drink.demand > drink0.demand && drink.demand <= 1);
  assert.equal(both.products.find(p => p.id === 'bread').shelfCap, bread0.shelfCap, 'other shelves unchanged');
  assert.equal(JSON.stringify(SPAZA_BUSINESS), before, 'base definition untouched');
  assert.equal(upgradeUpkeepPerDay(SPAZA, ['storeroom_racks']), 0);
  assert.equal(upgradeUpkeepPerDay(SPAZA, ['storeroom_racks', 'second_fridge']), 8);
});

test('upgrade checks: order, money, ownership, future businesses', () => {
  const facts = (upgradeIds, money, ownsBusiness = true) => ({ ownsBusiness, upgradeIds, money });
  assert.equal(upgradeCheck(SPAZA, 'storeroom_racks', facts([], 5000)).ok, true);
  assert.equal(upgradeCheck(SPAZA, 'storeroom_racks', facts([], 100)).reason, 'cant_afford');
  assert.equal(upgradeCheck(SPAZA, 'second_fridge', facts([], 5000)).reason, 'requires');
  assert.equal(upgradeCheck(SPAZA, 'second_fridge', facts(['storeroom_racks'], 5000)).ok, true);
  assert.equal(upgradeCheck(SPAZA, 'storeroom_racks', facts(['storeroom_racks'], 5000)).reason, 'owned');
  assert.equal(upgradeCheck(SPAZA, 'gold_till', facts([], 5000)).reason, 'unknown');
  assert.equal(upgradeCheck(SPAZA, 'storeroom_racks', facts([], 5000, false)).reason, 'not_owned_business');
  assert.equal(upgradeCheck(byId('kota_takeaway'), 'second_fryer', facts([], 1e6)).ok, true);
  const future = byId('car_wash');
  assert.equal(upgradeCheck(future, future.upgrades[0].id, facts([], 1e6)).reason, 'not_supported');
});

test('requirements report progress for each condition', () => {
  const owns = (id) => id === 'spaza_shop';
  const r = checkRequirements(byId('kota_takeaway').unlock, { totalRevenue: 10000, level: 6, owns });
  assert.equal(r.met, false);
  assert.deepEqual(r.items.map(i => [i.type, i.met]), [['totalRevenue', false], ['level', true]]);
  assert.equal(checkRequirements(byId('kota_takeaway').unlock, { totalRevenue: 25000, level: 5, owns }).met, true);
  assert.equal(checkRequirements({}, { totalRevenue: 0, level: 1, owns }).met, true);
});

test('future businesses stay coming soon even when every requirement is met', () => {
  const rich = { totalRevenue: 1e9, level: 99, owns: () => true, plotStatus: () => 'available' };
  const wash = opportunityState(byId('car_wash'), { ...rich, owns: (id) => id !== 'car_wash' });
  assert.equal(wash.state, 'coming_soon');
  assert.equal(wash.requirements.met, true);
  assert.equal(opportunityState(byId('barber_shop'), { ...rich, owns: (id) => id !== 'barber_shop' }).state, 'ready');
  assert.equal(opportunityState(byId('kota_takeaway'), { ...rich, owns: (id) => id === 'spaza_shop' }).state, 'ready');
  assert.equal(opportunityState(SPAZA, rich).state, 'owned');
  for (const id of APPROVED_ORDER.filter(x => !PLAYABLE.includes(x))) {
    assert.notEqual(opportunityState(byId(id), { ...rich, owns: () => false }).state, 'ready', id);
  }
});

test('no plot can be bought while its business is configuration only', () => {
  const playablePlots = PLAYABLE.map(id => byId(id).location.plotId);
  for (const plot of TOWNSHIP_WORLD.plots.filter(p => !playablePlots.includes(p.id))) {
    const check = plotPurchaseCheck(plot, { plotStatus: 'available', plannedFor: businessForPlot(plot.id), money: 1e9 });
    assert.equal(check.ok, false, plot.id);
    assert.equal(check.reason, 'no_business', plot.id);
  }
  const kota = plotById('plot_kota');
  assert.equal(plotPurchaseCheck(kota, { plotStatus: 'locked', plannedFor: byId('kota_takeaway'), money: 1e9 }).reason, 'locked');
  assert.equal(plotPurchaseCheck(plotById('lot_spaza'), { plotStatus: 'owned', plannedFor: SPAZA, money: 0 }).reason, 'owned');
  // The rule itself, with a playable business planned for the plot:
  assert.equal(plotPurchaseCheck(kota, { plotStatus: 'available', plannedFor: SPAZA, money: 100 }).reason, 'cant_afford');
  assert.equal(plotPurchaseCheck(kota, { plotStatus: 'available', plannedFor: SPAZA, money: 1e6 }).ok, true);
});

test('hiring: workstations set capacity, future businesses cannot hire', () => {
  const thandi = { roleKey: 'shop_assistant', characterId: 'emp_shop_assistant', name: 'Thandi' };
  const kiosk = { level: 1, owned: ['shelving', 'counter_till', 'drinks_fridge'] };
  const [one] = hiringSlots(SPAZA, SPAZA_BUSINESS, [thandi], kiosk);
  assert.equal(one.reason, 'open', 'a second assistant fits the kiosk');
  assert.equal(one.role.title, 'Shop assistant');
  const [full] = hiringSlots(SPAZA, SPAZA_BUSINESS, [thandi, thandi], kiosk);
  assert.equal(full.reason, 'no_workstation');
  assert.equal(full.blockedBy, 'staff_post');
  const KOTA = byId('kota_takeaway');
  const [noFryer] = hiringSlots(KOTA, BUSINESSES.kota_takeaway, [], { level: 1, owned: [] });
  assert.equal(noFryer.reason, 'no_workstation', 'a cook needs a fryer or griddle');
  const [cook] = hiringSlots(KOTA, BUSINESSES.kota_takeaway, [thandi], { level: 1, owned: ['deep_fryer'] });
  assert.equal(cook.reason, 'open');
  const [wash] = hiringSlots(byId('car_wash'), null, []);
  assert.equal(wash.reason, 'not_playable');
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} passed`);
if (passed !== results.length) process.exit(1);
