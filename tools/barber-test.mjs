// Barber shop tests: the service definition against its catalogue entry,
// services and supplies by premises level, its upgrades, its premises
// layouts, and a haircut through the shared kitchen ledger (kitchen.js).
// Run: node tools/barber-test.mjs

import assert from 'node:assert/strict';
import { BARBER_BUSINESS as DEF } from '../src/business-config.js';
import {
  getCatalogEntry, applyPremises, applyUpgrades, premisesLevel, premisesLevels, workstationCapacity,
  isPlayable, isOrderModel, upgradeCheck,
} from '../src/business-registry.js';
import { TOWNSHIP_WORLD } from '../src/world-config.js';
import { INTERIOR_THEMES } from '../src/interior-config.js';
import { OFFICE_TYPES, ROOM_COSTS, AGENT_SALARY, AGENT_ROLES } from '../src/config.js';
import { toCents } from '../src/inventory.js';
import { rollBudgetCents } from '../src/customer.js';
import {
  createFoodLedger, buyIngredients, startCooking, newTxId, sellOrder, chooseFoodOrder, portionsLeft,
} from '../src/kitchen.js';

let passed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push(`  ok   ${name}`); }
  catch (e) { results.push(`  FAIL ${name}\n       ${e.message}`); }
}

const ENTRY = getCatalogEntry('barber_shop');
const atLevel = (level) => applyPremises(DEF, premisesLevel(ENTRY, level));
const fittings = [...ENTRY.equipment, ...ENTRY.upgrades].map(f => f.id);

// ─── Definition ────────────────────────────────────────────

test('the barber is a playable service business on the order engine', () => {
  assert.ok(isPlayable(ENTRY));
  assert.equal(ENTRY.playableDef, DEF.id);
  assert.equal(DEF.model, 'service');
  assert.ok(isOrderModel(DEF.model));
  assert.equal(DEF.kitchen.slotsPerCook, 1, 'one customer per barber');
  assert.ok(DEF.kitchen.seated, 'served in a chair');
  assert.equal(ROOM_COSTS[DEF.premisesRoom], ENTRY.operating.rentPerDay, 'rent matches the catalogue');
  assert.equal(DEF.utilitiesPerDay, ENTRY.operating.utilitiesPerDay);
  assert.ok(OFFICE_TYPES[DEF.premisesRoom], 'the premises room exists');
});

test('opening services and supplies match the catalogue', () => {
  const open = atLevel(1);
  assert.deepEqual(open.menu.map(m => m.id), ENTRY.services.map(s => s.id));
  for (const s of ENTRY.services) {
    const m = open.menu.find(x => x.id === s.id);
    assert.equal(m.price, s.price, s.id);
    assert.deepEqual(m.recipe, s.consumables, s.id);
    assert.equal(m.prepTicks, Math.round(s.minutes * 1.25), `${s.id}: chair time`);
  }
  for (const c of ENTRY.consumables) assert.equal(DEF.ingredients.find(g => g.id === c.id)?.unitCost, c.unitCost, c.id);
});

test('every service needs real fittings and costs less in supplies than it earns', () => {
  for (const m of DEF.menu) {
    assert.ok(m.needs.includes('barber_chair'), `${m.id} is done in a chair`);
    for (const f of m.needs) assert.ok(fittings.includes(f), `${m.id} needs ${f}`);
    let cost = 0;
    for (const [g, n] of Object.entries(m.recipe)) {
      const item = DEF.ingredients.find(x => x.id === g);
      assert.ok(item, `${m.id}: ${g}`);
      assert.ok((item.minLevel || 1) <= (m.minLevel || 1), `${m.id}: ${g} is stocked by then`);
      cost += item.unitCost * n;
    }
    assert.ok(m.price > cost * 3, `${m.id}: R${m.price} against R${cost.toFixed(2)} of supplies`);
  }
});

test('staff: wages and titles match, barbers serve, the receptionist takes the money', () => {
  for (const r of ENTRY.employees) {
    const s = DEF.staff[r.role];
    assert.ok(s, r.role);
    assert.equal(s.dailyWage, r.wagePerDay, r.role);
    assert.equal(AGENT_SALARY[r.role], r.wagePerDay, r.role);
    assert.equal(AGENT_ROLES[r.role]?.office, DEF.premisesRoom, r.role);
  }
  assert.ok(DEF.staff.barber.cooks && DEF.staff.senior_barber.cooks);
  assert.ok(DEF.staff.barber_receptionist.takesOrders);
  assert.ok(DEF.staff.barber_assistant.prepSpeed > 0);
});

// ─── Growth ────────────────────────────────────────────────

test('each premises level adds services, supplies, customers and chairs', () => {
  const ids = (lv) => atLevel(lv).menu.map(m => m.id);
  assert.deepEqual(ids(2).filter(x => !ids(1).includes(x)), ['hot_towel_shave']);
  assert.deepEqual(ids(3).filter(x => !ids(2).includes(x)), ['hair_design', 'dye_fade']);
  assert.ok(atLevel(2).ingredients.some(g => g.id === 'shave_cream') && !atLevel(1).ingredients.some(g => g.id === 'shave_cream'));
  assert.ok(atLevel(3).ingredients.some(g => g.id === 'hair_dye'));
  assert.equal(atLevel(3).allMenu.length, DEF.menu.length, 'the full list is kept for the ledger');
  let last = { perDay: 0, maxVisitors: 0, chairs: 0 };
  for (const p of premisesLevels(ENTRY)) {
    const d = atLevel(p.level);
    const chairs = workstationCapacity(ENTRY, 'chair', { level: p.level, owned: fittings });
    assert.ok(d.customers.perDay > last.perDay, `level ${p.level}: more customers`);
    assert.ok(d.customers.maxVisitors >= last.maxVisitors, `level ${p.level}: room for them`);
    assert.ok(chairs > last.chairs, `level ${p.level}: more chairs`);
    last = { perDay: d.customers.perDay, maxVisitors: d.customers.maxVisitors, chairs };
    if (p.level > 1) assert.ok(p.cost > 0 && p.requires?.businessRevenue > 0 && p.requires?.customersServed > 0 && p.effects.upkeepPerDay > 0, `level ${p.level}: costs and requirements`);
  }
  assert.deepEqual([1, 2, 3].map(lv => workstationCapacity(ENTRY, 'chair', { level: lv, owned: fittings })), [2, 4, 6]);
});

test('premium lounge services: asked for only by those who like them, and affordable to them', () => {
  assert.equal(atLevel(2).customers.budgetMult, undefined);
  const mult = atLevel(3).customers.budgetMult;
  assert.ok(mult > 1, 'lounge customers have more to spend');
  for (const id of ['hair_design', 'dye_fade']) {
    const m = DEF.menu.find(x => x.id === id);
    assert.equal(m.appeal, 0, `${id}: no appeal to customers who do not name it`);
    const fans = DEF.customers.roster.filter(c => c.likes[id]);
    assert.ok(fans.length > 0, `${id}: someone wants it`);
    for (const c of fans) assert.ok(c.budget[1] * mult >= m.price, `${c.profile} can afford ${id} at level 3`);
  }
  assert.equal(rollBudgetCents({ budget: [77, 77] }, Math.random, mult), toCents(Math.round(77 * mult)), 'budgets scale in whole rands');
});

test('upgrades change how the shop works, not just a number', () => {
  const base = atLevel(1);
  const bench = applyUpgrades(base, ENTRY, ['waiting_bench']);
  assert.equal(bench.customers.patienceTicks, Math.round(base.customers.patienceTicks * 1.4));
  const clippers = applyUpgrades(base, ENTRY, ['premium_clippers']);
  assert.ok(Math.abs(clippers.kitchen.cookSpeed - base.kitchen.cookSpeed * 1.2) < 1e-9);
  assert.equal(base.kitchen.cookSpeed, 1, 'the base definition is untouched');
  assert.equal(workstationCapacity(ENTRY, 'chair', { level: 1, owned: ['barber_chair'] }), 1);
  assert.equal(workstationCapacity(ENTRY, 'chair', { level: 1, owned: ['barber_chair', 'second_chair'] }), 2);
  assert.equal(workstationCapacity(ENTRY, 'reception', { level: 2, owned: ['reception_desk'] }), 1);
  const facts = { ownsBusiness: true, upgradeIds: [], money: 1e6 };
  assert.equal(upgradeCheck(ENTRY, 'reception_desk', { ...facts, level: 1 }).reason, 'premises_level');
  assert.equal(upgradeCheck(ENTRY, 'reception_desk', { ...facts, level: 2 }).ok, true);
  assert.equal(upgradeCheck(ENTRY, 'second_chair', { ...facts, level: 1 }).ok, true);
});

// ─── Premises layouts ──────────────────────────────────────

test('every premises layout fits the plot, opens on School Street and seats every chair', () => {
  const plot = TOWNSHIP_WORLD.plots.find(p => p.id === ENTRY.location.plotId);
  for (const p of premisesLevels(ENTRY)) {
    const L = TOWNSHIP_WORLD.plan.premisesLayouts[p.layout];
    assert.ok(L, p.layout);
    assert.equal(L.type, DEF.premisesRoom, `${p.layout}: room type`);
    assert.ok(L.x >= plot.x && L.y >= plot.y && L.x + L.w <= plot.x + plot.w && L.y + L.h <= plot.y + plot.h, `${p.layout}: inside the plot`);
    assert.equal(L.y + L.h, 12, `${p.layout}: front wall on School Street`);
    const T = INTERIOR_THEMES[L.theme];
    assert.equal(T.room, DEF.premisesRoom, `${p.layout}: theme room`);
    const chairs = workstationCapacity(ENTRY, 'chair', { level: p.level, owned: fittings });
    assert.ok(T.seatTiles.length >= chairs, `${p.layout}: a seat per chair`);
    assert.ok(T.workTiles.length >= chairs, `${p.layout}: a work tile per chair`);
    const inside = ([x, y]) => x >= 0 && y >= 0 && x < L.w && y < L.h;
    for (const key of ['seatTiles', 'workTiles', 'customerTiles', 'waitTiles']) {
      for (const t of T[key]) assert.ok(inside(t), `${p.layout}.${key} ${t}`);
    }
    const seats = new Set(T.seatTiles.map(t => t.join()));
    const chairsAt = new Set(T.furniture.filter(f => f.type === 'chair').map(f => `${f.lx},${f.ly}`));
    for (const s of seats) assert.ok(chairsAt.has(s), `${p.layout}: seat ${s} is a chair`);
    const solid = new Set(T.furniture.filter(f => !['chair', 'plant', 'rug'].includes(f.type)).map(f => `${f.lx},${f.ly}`));
    for (const key of ['workTiles', 'customerTiles', 'waitTiles']) {
      for (const t of T[key]) assert.ok(!solid.has(t.join()) && !seats.has(t.join()), `${p.layout}.${key} ${t} is free floor`);
    }
    const [dx, dy, edge] = T.doors[0];
    assert.equal(edge, 'bottom');
    assert.equal(dy, L.h - 1, `${p.layout}: door on the front row`);
    assert.ok(!solid.has(`${dx},${dy}`), `${p.layout}: door tile is clear`);
    if (p.level >= 2) assert.ok(T.stations.reception, `${p.layout}: a reception post`);
    assert.ok(T.stations.assist, `${p.layout}: an assistant post`);
  }
});

// ─── A haircut through the ledger ──────────────────────────

test('a haircut uses its supplies and is paid for at the agreed price', () => {
  const def = atLevel(1);
  const L = createFoodLedger(def);
  const w = { cents: toCents(5000) };
  for (const g of def.ingredients) assert.ok(buyIngredients(def, L, w, g.id, 10).ok, g.id);
  const choice = chooseFoodOrder(def, L, { likes: { haircut: 1 }, budgetCents: toCents(60), count: 1, available: ['haircut'], rng: () => 0 });
  assert.equal(choice.reason, 'ok');
  assert.deepEqual(choice.items, [{ id: 'haircut', qty: 1 }]);
  const o = { id: 'o1', items: choice.items, state: 'queued', cogsCents: 0, totalCents: toCents(50) };
  assert.ok(startCooking(def, L, o).ok);
  assert.equal(L.ingredients.blade.store, 9);
  assert.equal(L.ingredients.neck_strip.store, 9);
  assert.equal(o.cogsCents, toCents(2.5));
  o.state = 'ready';
  const before = w.cents;
  assert.ok(sellOrder(def, L, w, newTxId(L), o).ok);
  assert.equal(w.cents - before, toCents(50));
  assert.equal(L.today.revenueCents, toCents(50));
  assert.equal(L.menu.haircut.soldTotal, 1);
  assert.ok(L.menu.dye_fade, 'later services have a ledger entry from the start');
});

test('no supplies, no service', () => {
  const def = atLevel(1);
  const L = createFoodLedger(def);
  assert.equal(portionsLeft(def, L, 'haircut'), 0);
  const choice = chooseFoodOrder(def, L, { likes: { haircut: 1 }, budgetCents: toCents(100), count: 1, available: ['haircut'], rng: () => 0 });
  assert.notEqual(choice.reason, 'ok');
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} passed`);
if (passed !== results.length) process.exit(1);
