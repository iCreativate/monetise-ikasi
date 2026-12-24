// Workforce rules: workstation capacity, several people per role, roles
// side by side, upgrades and premises levels unlocking places, who is
// hired next, wages for a whole team, and v11 saves (src/business-registry.js,
// src/payroll.js, src/save-format.js). Every business category is covered:
// the spaza, Kota and barber are playable; car wash and salon are checked
// at configuration level until they can be opened.
// Run: node tools/workforce-test.mjs
// The live game (hiring, dismissing, moving, saving) is checked in the
// browser by tools/workforce-check.mjs.

import assert from 'node:assert/strict';
import { BUSINESSES, WORKFORCE } from '../src/business-config.js';
import {
  getCatalogEntry, hiringSlots, workstationCapacity, workstationUse, nextHire, setupSteps, staffRoles,
} from '../src/business-registry.js';
import { settlePayroll } from '../src/payroll.js';
import { SAVE_VERSION, migrate } from '../src/save-format.js';

let passed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push(`  ok   ${name}`); }
  catch (e) { results.push(`  FAIL ${name}\n       ${e.message}`); }
}

const SPAZA = getCatalogEntry('spaza_shop');
const KOTA = getCatalogEntry('kota_takeaway');
const BARBER = getCatalogEntry('barber_shop');
const WASH = getCatalogEntry('car_wash');
const SALON = getCatalogEntry('hair_salon');

// The roles' hiring rows, ignoring "not playable" so configuration-only
// businesses can be checked against their workstations.
function rows(entry, staff, facts) {
  const def = BUSINESSES[entry.playableDef] || { staff: Object.fromEntries(staffRoles(entry).map(r => [r.role, {}])) };
  const asPlayable = { ...entry, status: 'playable', playableDef: entry.playableDef || entry.id };
  const playable = BUSINESSES[asPlayable.playableDef] ? asPlayable : null;
  if (playable) return hiringSlots(playable, def, staff, facts);
  // Configuration-only: same rules, without the playable check.
  const stations = workstationUse(entry, staff, facts);
  return staffRoles(entry).map(role => {
    const missing = (role.needs || []).filter(id => !facts.owned.includes(id));
    const free = Math.min(...role.stations.map(k => {
      const st = stations.find(x => x.key === k);
      return Math.max(0, st.capacity - st.used);
    }));
    const reason = (role.minLevel || 1) > facts.level ? 'premises_level' : missing.length ? 'needs_equipment' : free <= 0 ? 'no_workstation' : 'open';
    return { role, free, canHire: reason === 'open', reason };
  });
}

// Hires into roleKey until it is full; returns the team and how many were hired.
function hireUntilFull(entry, roleKey, facts, staff = []) {
  const team = [...staff];
  let hired = 0;
  for (let i = 0; i < 50; i++) {
    const row = rows(entry, team, facts).find(x => x.role.role === roleKey);
    if (!row.canHire) return { team, hired, reason: row.reason };
    team.push({ roleKey, characterId: row.role.characterId, name: `${roleKey}-${i}` });
    hired++;
  }
  throw new Error(`${roleKey}: never filled`);
}

const allEquipment = (entry) => (entry.equipment || []).map(e => e.id);

// ─── Spaza ──────────────────────────────────────────────────

test('spaza kiosk: two shop assistants fit, a third does not', () => {
  const facts = { level: 1, owned: allEquipment(SPAZA) };
  const r = hireUntilFull(SPAZA, 'shop_assistant', facts);
  assert.equal(r.hired, 2);
  assert.equal(r.reason, 'no_workstation');
});

test('spaza: assistants, a cashier, a stock assistant and a supervisor work side by side', () => {
  const facts = { level: 3, owned: [...allEquipment(SPAZA), 'storeroom_racks'] };
  let team = [];
  for (const role of ['shop_assistant', 'spaza_cashier', 'spaza_stock_assistant']) {
    const row = rows(SPAZA, team, facts).find(x => x.role.role === role);
    assert.ok(row.canHire, `${role}: ${row.reason}`);
    team.push({ roleKey: role });
  }
  // Three places behind the counter at the walk-in shop: full.
  assert.equal(rows(SPAZA, team, facts).find(x => x.role.role === 'spaza_supervisor').reason, 'no_workstation');
  const market = { level: 5, owned: facts.owned };
  team = hireUntilFull(SPAZA, 'spaza_cashier', market).team;
  assert.equal(team.length, 2, 'two tills at the supermarket');
  team.push({ roleKey: 'spaza_supervisor' });
  team.push({ roleKey: 'shop_assistant' });
  assert.equal(workstationUse(SPAZA, team, market).find(s => s.key === 'staff_post').used, 4);
  assert.equal(rows(SPAZA, team, market).find(x => x.role.role === 'shop_assistant').reason, 'no_workstation');
});

test('spaza: cashiers need the till, stock assistants the storeroom racks, supervisors level 2', () => {
  const none = { level: 1, owned: [] };
  const r = Object.fromEntries(rows(SPAZA, [], none).map(x => [x.role.role, x.reason]));
  assert.equal(r.spaza_cashier, 'needs_equipment');
  assert.equal(r.spaza_stock_assistant, 'needs_equipment');
  assert.equal(r.spaza_supervisor, 'premises_level');
  assert.equal(r.shop_assistant, 'open');
});

test('spaza premises levels add places behind the counter', () => {
  const at = (level) => workstationCapacity(SPAZA, 'staff_post', { level, owned: [] });
  assert.deepEqual([1, 2, 3, 4, 5].map(at), [2, 2, 3, 3, 4]);
  assert.equal(workstationCapacity(SPAZA, 'stockroom', { level: 1, owned: [] }), 0);
  assert.equal(workstationCapacity(SPAZA, 'stockroom', { level: 3, owned: ['storeroom_racks'] }), 2);
});

test('spaza setup still asks for one shop assistant only', () => {
  const s = setupSteps(SPAZA, BUSINESSES.spaza_shop, { equipment: [], stockValue: 0, staff: [] });
  assert.deepEqual(s.steps.filter(x => x.type === 'staff').map(x => x.role), ['shop_assistant']);
});

// ─── Kota ───────────────────────────────────────────────────

test('kota shop: one cook per fryer or griddle', () => {
  assert.equal(hireUntilFull(KOTA, 'kota_cook', { level: 1, owned: ['deep_fryer'] }).hired, 1);
  assert.equal(hireUntilFull(KOTA, 'kota_cook', { level: 1, owned: ['deep_fryer', 'griddle'] }).hired, 2);
  assert.equal(hireUntilFull(KOTA, 'kota_cook', { level: 1, owned: [] }).hired, 0);
});

test('kota: the second fryer and bigger premises make room for more cooks and staff', () => {
  const eq = allEquipment(KOTA);
  const cooks = (level, extra = []) => workstationCapacity(KOTA, 'cook_line', { level, owned: [...eq, ...extra] });
  assert.deepEqual([cooks(1), cooks(1, ['second_fryer']), cooks(3, ['second_fryer']), cooks(4, ['second_fryer'])], [2, 3, 4, 5]);
  const tills = (level) => workstationCapacity(KOTA, 'till', { level, owned: ['till_point'] });
  assert.deepEqual([tills(2), tills(3), tills(4)], [1, 2, 3], 'one, two and three tills');
  assert.equal(workstationCapacity(KOTA, 'floor', { level: 3, owned: ['dining_area'] }), 2);
});

test('kota restaurant: several cooks, cashiers, prep assistants and servers at once', () => {
  const facts = { level: 4, owned: [...allEquipment(KOTA), 'second_fryer', 'till_point', 'chip_warmer', 'dining_area', 'host_stand'] };
  let team = [];
  const counts = {};
  for (const role of ['kota_line_cook', 'kota_cashier', 'kota_prep', 'kota_server', 'kota_kitchen_hand']) {
    const r = hireUntilFull(KOTA, role, facts, team);
    team = r.team;
    counts[role] = r.hired;
  }
  assert.equal(counts.kota_line_cook, 5);
  assert.equal(counts.kota_cashier, 3);
  assert.equal(counts.kota_prep, 2);
  assert.equal(counts.kota_server, 3);
  assert.equal(counts.kota_kitchen_hand, 2);
  // Cooks share the cooking stations: a head cook no longer fits.
  assert.equal(rows(KOTA, team, facts).find(x => x.role.role === 'kota_head_cook').reason, 'no_workstation');
});

// ─── Service businesses (configuration) ─────────────────────

test('barber: one barber per chair; the second chair and bigger premises add chairs', () => {
  const base = { level: 1, owned: allEquipment(BARBER) };
  assert.equal(hireUntilFull(BARBER, 'barber', base).hired, 1);
  const more = { level: 1, owned: [...base.owned, 'second_chair', 'waiting_bench'] };
  let r = hireUntilFull(BARBER, 'barber', more);
  assert.equal(r.hired, 2);
  r = hireUntilFull(BARBER, 'barber_assistant', more, r.team);
  assert.equal(r.hired, 1);
  assert.equal(hireUntilFull(BARBER, 'barber_receptionist', more, r.team).reason, 'premises_level', 'reception from level 2');
  const reception = { level: 2, owned: [...more.owned, 'reception_desk'] };
  r = hireUntilFull(BARBER, 'barber', reception);
  assert.equal(r.hired, 3, 'level 2 adds a third chair');
  r = hireUntilFull(BARBER, 'barber_receptionist', reception, r.team);
  assert.equal(r.hired, 1);
  const lounge = { level: 3, owned: [...reception.owned, 'premium_clippers'] };
  r = hireUntilFull(BARBER, 'barber', lounge);
  assert.equal(r.hired, 4, 'the lounge has four chairs');
  assert.equal(hireUntilFull(BARBER, 'senior_barber', lounge, r.team).reason, 'no_workstation', 'a senior barber needs a free chair');
  assert.equal(hireUntilFull(BARBER, 'senior_barber', lounge).hired, 4);
  assert.equal(rows(BARBER, [], { level: 1, owned: ['barber_chair'] }).find(x => x.role.role === 'barber').reason, 'needs_equipment', 'no clippers, no barber');
});

test('car wash: two attendants per bay; the second bay doubles them', () => {
  const base = { level: 1, owned: allEquipment(WASH) };
  assert.equal(hireUntilFull(WASH, 'car_wash_attendant', base).hired, 2);
  const two = { level: 1, owned: [...base.owned, 'second_bay'] };
  let r = hireUntilFull(WASH, 'car_wash_attendant', two);
  assert.equal(r.hired, 4);
  r = hireUntilFull(WASH, 'car_wash_finisher', two, r.team);
  assert.equal(r.hired, 2);
  r = hireUntilFull(WASH, 'car_wash_supervisor', two, r.team);
  assert.equal(r.hired, 1);
  assert.equal(hireUntilFull(WASH, 'car_wash_supervisor', base).hired, 0, 'a supervisor needs the second bay');
});

test('salon: one stylist per station; the second station adds one', () => {
  const base = { level: 1, owned: allEquipment(SALON) };
  assert.equal(hireUntilFull(SALON, 'hair_stylist', base).hired, 1);
  const more = { level: 1, owned: [...base.owned, 'second_station', 'product_shelf'] };
  let r = hireUntilFull(SALON, 'hair_stylist', more);
  assert.equal(r.hired, 2);
  r = hireUntilFull(SALON, 'salon_assistant', more, r.team);
  r = hireUntilFull(SALON, 'salon_receptionist', more, r.team);
  assert.equal(r.team.length, 4);
});

test('service businesses cannot hire in the game yet', () => {
  for (const entry of [WASH, SALON]) {
    for (const x of hiringSlots(entry, null, [], { level: 1, owned: allEquipment(entry) })) {
      assert.equal(x.reason, 'not_playable', `${entry.id}/${x.role.role}`);
    }
  }
});

// ─── Who is hired ───────────────────────────────────────────

test('a character plays several people, each with their own name', () => {
  const role = SPAZA.employees[0];
  const def = BUSINESSES.spaza_shop;
  const staff = [];
  for (let i = 0; i < 4; i++) {
    const who = nextHire(role, def, staff, { fallbackNames: WORKFORCE.staffNames });
    assert.equal(who.characterId, 'emp_shop_assistant');
    staff.push(who);
  }
  assert.equal(new Set(staff.map(s => s.name)).size, 4, 'unique names');
  assert.equal(staff[0].name, 'Thandi');
});

test('a cast role spreads hires across its cast before repeating', () => {
  const role = KOTA.employees.find(r => r.role === 'kota_cashier');
  const def = BUSINESSES.kota_takeaway;
  const staff = [];
  for (let i = 0; i < 3; i++) staff.push(nextHire(role, def, staff, { fallbackNames: WORKFORCE.staffNames }));
  assert.deepEqual(staff.map(s => s.characterId), ['emp_kota_fj_cashier_f', 'emp_kota_fj_cashier_m', 'emp_kota_fj_cashier_f']);
  assert.deepEqual(staff.slice(0, 2).map(s => s.name), ['Zanele', 'Bongani']);
  assert.ok(!['Zanele', 'Bongani'].includes(staff[2].name), 'the third cashier has a new name');
});

test('names are unique across the empire', () => {
  const role = KOTA.employees[0];
  const who = nextHire(role, BUSINESSES.kota_takeaway, [], { fallbackNames: WORKFORCE.staffNames, takenNames: ['Sipho'] });
  assert.notEqual(who.name, 'Sipho');
});

// ─── Wages ──────────────────────────────────────────────────

test('a whole team is paid, and an unpaid team all count unpaid days', () => {
  const team = [{ name: 'A', mood: 0.8 }, { name: 'B', mood: 0.8 }, { name: 'C', mood: 0.8 }];
  const lines = { spaza_shop: { wagesCents: 30000, rentCents: 2000, utilitiesCents: 0, upkeepCents: 0 } };
  const paid = settlePayroll(100000, lines, { spaza_shop: team });
  assert.equal(paid.chargedCents, 32000);
  assert.equal(paid.paidStaff.length, 3);
  const short = settlePayroll(20000, lines, { spaza_shop: team });
  assert.equal(short.unpaidStaff.length, 3);
  assert.equal(short.chargedCents, 2000);
});

// ─── Saves ──────────────────────────────────────────────────

test(`a v11 save loads as v${SAVE_VERSION}: staff keep their roles with no hire day`, () => {
  const v11 = { staff: [{ roleKey: 'shop_assistant', name: 'Thandi', businessId: 'spaza_shop', salary: 100 }] };
  const d = migrate(v11, 11);
  assert.equal(d.staff[0].roleKey, 'shop_assistant');
  assert.equal(d.staff[0].hiredDay, null);
  assert.ok(SPAZA.employees.some(r => r.role === d.staff[0].roleKey), 'still a spaza role');
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} passed`);
if (passed !== results.length) process.exit(1);
