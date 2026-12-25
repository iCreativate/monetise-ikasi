// Save format, migration and idle-income tests for src/save-format.js and
// src/offline.js against the spaza catalogue.
// Run: node tools/save-test.mjs

import assert from 'node:assert/strict';
import { SPAZA_BUSINESS as DEF, KOTA_BUSINESS as KOTA } from '../src/business-config.js';
import { createFoodLedger, buyIngredients, closeFoodDay } from '../src/kitchen.js';
import { OFFLINE } from '../src/save-config.js';
import { emptyAutomation } from '../src/automation-rules.js';
import { emptyProcurement } from '../src/procurement-rules.js';
import { emptyMilestones } from '../src/milestone-rules.js';
import {
  SAVE_FORMAT, SAVE_VERSION, checksum, encodeSave, decodeSave, normaliseBusiness, normaliseEmpire,
  normaliseFoodLedger,
} from '../src/save-format.js';
import {
  awayWindow, awayCustomersPerDay, tradeWhileAway, runAway, shopTrader, foodTrader, kitchenOrdersPerDay,
} from '../src/offline.js';
import {
  toCents, createLedger, purchaseStock, restockAll, sellBasket, newTxId, inventoryValueCents,
} from '../src/inventory.js';

const HOUR = 3600 * 1000;
const DAY_TICKS = 600;
const T0 = Date.UTC(2026, 11, 19, 8, 0, 0);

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

function business({ stocked = true, liveDays = 3, arrivals = 30 } = {}) {
  const b = createLedger(DEF);
  b.openingStockCents = 0;
  b.customerStats = { arrived: 0, paid: 0, lost: { nothing: 0, too_dear: 0, just_looking: 0, walk_out: 0, impatient: 0 } };
  b.stats = { daysClosed: 0, profitableDays: 0, expensesCents: 0 };
  b.demand = { ticks: liveDays * DAY_TICKS, arrivals };
  if (stocked) {
    const w = { cents: toCents(100000) };
    for (const p of DEF.products) purchaseStock(DEF, b, w, p.id, p.storeCap);
    restockAll(DEF, b);
  }
  return b;
}

const SPAZA_EQUIPMENT = ['shelving', 'counter_till', 'drinks_fridge'];
const ZERO_COSTS = { purchaseCents: 0, setupCents: 0, upgradesCents: 0, premisesCents: 0 };

function spazaRecord(overrides = {}) {
  return {
    plotId: 'lot_spaza', status: 'operational', purchasedDay: 1, openedDay: 1, level: 1,
    upgrades: [], equipment: [...SPAZA_EQUIPMENT], condition: {}, costs: { ...ZERO_COSTS }, ...NOTHING_OWED, ...overrides,
  };
}

// The arrears fields every loaded ownership record has (save v14).
const NO_ARREARS = { rentCents: 0, utilitiesCents: 0, upkeepCents: 0 };
const NOTHING_OWED = { arrears: { ...NO_ARREARS }, arrearsDays: 0, closedFor: null, arrearsPaidToday: { ...NO_ARREARS } };
const EMPIRE_EXTRAS = { loan: null, distress: { bankruptDays: 0 } };

function gameData(overrides = {}) {
  return {
    companyType: 'fashion_retail',
    money: 3500, totalRevenue: 1200, reputation: 40, day: 4, dayTicks: 120, week: 1,
    debt: 0, loanCount: 0, gameWon: false,
    business: business(),
    ledgers: {},
    staff: [{ roleKey: 'shop_assistant', name: 'Thandi', characterId: 'emp_shop_assistant', stationRoom: 'shopfront', businessId: 'spaza_shop', salary: 100, mood: 0.8, energy: 0.9, skill: 0.4 }],
    world: { plots: { kota_site: 'available' }, expansions: ['spaza_backyard'] },
    progress: { level: 2, bonusXp: 65, completed: ['first_sale', 'first_order'], claimed: ['first_sale'], achievements: { regulars: 3 } },
    notices: { items: [{ id: 1, text: 'hi', kind: 'info', day: 1 }], nextId: 2, seen: 1 },
    firedEventIds: ['ev1'],
    empire: { businesses: { spaza_shop: spazaRecord({ upgrades: ['storeroom_racks'] }) }, log: [] },
    ...overrides,
  };
}

const COSTS_PER_DAY = toCents(120);

function trade(b, walletCents, countedMs, { seed = 7, startDayTicks = 0, perDay = null, endDay = () => COSTS_PER_DAY, def = DEF } = {}) {
  return tradeWhileAway({
    def, ledger: b, walletCents, countedMs,
    customersPerDay: perDay ?? awayCustomersPerDay(DEF, b, 50, OFFLINE, DAY_TICKS),
    startDayTicks, dayTicks: DAY_TICKS, endDay, cfg: OFFLINE, rng: seeded(seed),
  });
}

function units(b) {
  let n = 0;
  for (const id in b.products) n += b.products[id].shelf + b.products[id].store;
  return n;
}

// Mirrors src/save.js: load, settle time since lastActiveAt, save with
// lastActiveAt moved forward (never back).
function loadSettleSave(text, now, seed = 3) {
  const d = decodeSave(text);
  assert.ok(d.ok, d.reason);
  const data = d.save.data;
  data.business = normaliseBusiness(DEF, data.business);
  const win = awayWindow(d.save.lastActiveAt, now, OFFLINE);
  let summary = null;
  if (!win.tooShort) {
    const r = trade(data.business, toCents(data.money), win.countedMs, { seed, startDayTicks: data.dayTicks });
    data.money = r.walletCents / 100;
    data.dayTicks = r.endDayTicks;
    data.day += r.summary.daysClosed;
    summary = r.summary;
  }
  const lastActiveAt = Math.max(d.save.lastActiveAt, now);
  return { text: encodeSave(data, { savedAt: now, lastActiveAt, sessionId: 's' }), summary, data };
}

// ─── Save format ───────────────────────────────────────────

test('round trip keeps every saved field', () => {
  const data = gameData();
  const d = decodeSave(encodeSave(data, { savedAt: T0, lastActiveAt: T0, sessionId: 'abc' }));
  assert.ok(d.ok, d.reason);
  assert.deepEqual(d.save.data, JSON.parse(JSON.stringify(data)));
  assert.equal(d.save.lastActiveAt, T0);
  assert.equal(d.save.sessionId, 'abc');
  assert.equal(d.migratedFrom, null);
});

test('missing or empty save is reported as missing', () => {
  assert.equal(decodeSave(null).reason, 'missing');
  assert.equal(decodeSave('').reason, 'missing');
});

test('truncated, edited or foreign saves are rejected as corrupt', () => {
  const text = encodeSave(gameData(), { savedAt: T0, lastActiveAt: T0, sessionId: 'a' });
  assert.equal(decodeSave(text.slice(0, text.length - 20)).reason, 'corrupt');
  assert.equal(decodeSave(text.replace('"money":3500', '"money":9999999')).reason, 'corrupt');
  assert.equal(decodeSave(JSON.stringify({ format: 'other', version: 1, data: {} })).reason, 'corrupt');
  assert.equal(decodeSave('{"format":"monetise-ikasi-save"}').reason, 'corrupt');
});

test('a save from a newer version is refused, not overwritten', () => {
  const data = gameData();
  const body = JSON.stringify(data);
  const env = { format: SAVE_FORMAT, version: SAVE_VERSION + 1, savedAt: T0, lastActiveAt: T0, checksum: checksum(body), data };
  assert.equal(decodeSave(JSON.stringify(env)).reason, 'too_new');
});

test('checksummed but malformed data is rejected as invalid', () => {
  for (const bad of [{ money: null }, { day: 0 }, { companyType: '' }, { staff: 'x' }, { world: { plots: {} } },
    { empire: null }, { empire: { businesses: { spaza_shop: { upgrades: 'all' } } } }]) {
    const data = { ...gameData(), ...bad };
    const text = encodeSave(data, { savedAt: T0, lastActiveAt: T0, sessionId: 'a' });
    assert.equal(decodeSave(text).reason, 'invalid', JSON.stringify(bad));
  }
  const data = gameData();
  data.business.products.bread.shelf = -3;
  assert.equal(decodeSave(encodeSave(data, { savedAt: T0, lastActiveAt: T0, sessionId: 'a' })).reason, 'invalid');
});

test('v1 save migrates to the current version', () => {
  const v1 = gameData();
  delete v1.empire;
  delete v1.progress.achievements;
  delete v1.business.stats;
  delete v1.business.demand;
  const body = JSON.stringify(v1);
  const env = { format: SAVE_FORMAT, version: 1, savedAt: T0, checksum: checksum(body), data: v1 };
  const d = decodeSave(JSON.stringify(env));
  assert.ok(d.ok, d.reason);
  assert.equal(d.migratedFrom, 1);
  assert.equal(d.save.version, SAVE_VERSION);
  assert.deepEqual(d.save.data.progress.achievements, {});
  assert.deepEqual(d.save.data.business.stats, { daysClosed: 3, profitableDays: 0 });
  assert.deepEqual(d.save.data.business.demand, { ticks: 0, arrivals: 0 });
  assert.equal(d.save.lastActiveAt, T0, 'v1 had no lastActiveAt: savedAt is used');
  assert.deepEqual(d.save.data.progress.claimed, ['first_sale']);
  assert.deepEqual(d.save.data.empire.businesses.spaza_shop.upgrades, []);
});

test('v2 save gains an ownership record for its business', () => {
  const v2 = gameData();
  delete v2.empire;
  const body = JSON.stringify(v2);
  const env = { format: SAVE_FORMAT, version: 2, savedAt: T0, lastActiveAt: T0, checksum: checksum(body), data: v2 };
  const d = decodeSave(JSON.stringify(env));
  assert.ok(d.ok, d.reason);
  assert.equal(d.migratedFrom, 2);
  assert.deepEqual(normaliseEmpire(d.save.data.empire), {
    businesses: { spaza_shop: spazaRecord() }, log: [], automation: emptyAutomation(), ...EMPIRE_EXTRAS, procurement: emptyProcurement(),
    milestones: emptyMilestones(),
  });
  const none = { ...gameData({ business: null }) };
  delete none.empire;
  const b2 = JSON.stringify(none);
  const d2 = decodeSave(JSON.stringify({ format: SAVE_FORMAT, version: 2, savedAt: T0, checksum: checksum(b2), data: none }));
  assert.deepEqual(d2.save.data.empire, { businesses: {}, log: [], automation: emptyAutomation(), ...EMPIRE_EXTRAS });
});

test('v14 save: Smart Operations owners keep auto-ordering as Daily Auto-Stock; others start with it off', () => {
  const load = (automation) => {
    const v14 = gameData();
    v14.empire = { ...v14.empire, automation: { ...emptyAutomation(), ...automation } };
    const body = JSON.stringify(v14);
    const d = decodeSave(JSON.stringify({ format: SAVE_FORMAT, version: 14, savedAt: T0, lastActiveAt: T0, checksum: checksum(body), data: v14 }));
    assert.ok(d.ok, d.reason);
    return normaliseEmpire(d.save.data.empire).procurement.enabled;
  };
  assert.deepEqual(load({ tier: 2 }), { spaza_shop: true });
  assert.deepEqual(load({ tier: 1 }), {});
  assert.deepEqual(load({ tier: 2, on: false }), {}, 'paused automation was not ordering');
});

test('v3 spaza owner keeps the shop open, equipped and paid for', () => {
  const v3 = gameData({
    world: { plots: { kota_site: 'available' }, expansions: ['spaza_backyard'] },
    empire: { businesses: { spaza_shop: { plotId: 'lot_spaza', upgrades: ['storeroom_racks'], openedDay: 1 } } },
  });
  const body = JSON.stringify(v3);
  const d = decodeSave(JSON.stringify({ format: SAVE_FORMAT, version: 3, savedAt: T0, lastActiveAt: T0, checksum: checksum(body), data: v3 }));
  assert.ok(d.ok, d.reason);
  assert.equal(d.migratedFrom, 3);
  const data = d.save.data;
  assert.deepEqual(normaliseEmpire(data.empire).businesses.spaza_shop, spazaRecord({ upgrades: ['storeroom_racks'] }));
  assert.deepEqual(data.empire.log, []);
  assert.equal(data.world.plots.lot_spaza, 'owned', 'the premises stay theirs');
  assert.equal(data.world.plots.kota_site, 'available');
  assert.equal(data.money, v3.money, 'cash is not touched');
  assert.deepEqual(data.business, { ...JSON.parse(JSON.stringify(v3.business)), history: [] }, 'ledger and stock carry over');
  assert.equal(data.staff.length, 1, 'staff carry over');
});

test('v4 new game with nothing bought round-trips', () => {
  const data = gameData({
    money: 5000, totalRevenue: 0, business: null, staff: [],
    world: { plots: {}, expansions: [] },
    empire: { businesses: {}, log: [] },
  });
  const d = decodeSave(encodeSave(data, { savedAt: T0, lastActiveAt: T0, sessionId: 'n' }));
  assert.ok(d.ok, d.reason);
  assert.equal(d.save.data.business, null);
  assert.deepEqual(d.save.data.empire, { businesses: {}, log: [] });
  assert.equal(d.save.data.money, 5000);
});

test('v4 owner keeps their shop at premises level 1 with nothing spent on premises', () => {
  const rec = spazaRecord({ costs: { purchaseCents: 120000, setupCents: 35000, upgradesCents: 0 } });
  delete rec.level;
  const v4 = gameData({ empire: { businesses: { spaza_shop: rec }, log: [] } });
  const body = JSON.stringify(v4);
  const d = decodeSave(JSON.stringify({ format: SAVE_FORMAT, version: 4, savedAt: T0, lastActiveAt: T0, checksum: checksum(body), data: v4 }));
  assert.ok(d.ok, d.reason);
  assert.equal(d.migratedFrom, 4);
  const r = d.save.data.empire.businesses.spaza_shop;
  assert.equal(r.level, 1);
  assert.deepEqual(r.costs, { purchaseCents: 120000, setupCents: 35000, upgradesCents: 0, premisesCents: 0 });
});

test('premises level and its cost round-trip; an unknown level falls back to 1', () => {
  const rec = spazaRecord({ level: 3, costs: { ...ZERO_COSTS, premisesCents: 2500000 } });
  const data = gameData({ empire: { businesses: { spaza_shop: rec }, log: [] } });
  const d = decodeSave(encodeSave(data, { savedAt: T0, lastActiveAt: T0, sessionId: 'p' }));
  assert.ok(d.ok, d.reason);
  assert.deepEqual(normaliseEmpire(d.save.data.empire).businesses.spaza_shop, rec);
  for (const level of [0, 9, '3', null]) {
    const e = normaliseEmpire({ businesses: { spaza_shop: { ...rec, level } } });
    assert.equal(e.businesses.spaza_shop.level, 1, String(level));
  }
});

test('a business under setup round-trips with its status, equipment and costs', () => {
  const rec = spazaRecord({
    status: 'setup', purchasedDay: 3, openedDay: null, equipment: ['shelving'],
    costs: { purchaseCents: 120000, setupCents: 35000, upgradesCents: 0, premisesCents: 0 },
  });
  const log = [
    { day: 3, businessId: 'spaza_shop', kind: 'purchase', amountCents: -120000, label: 'Spaza Shop' },
    { day: 3, businessId: 'spaza_shop', kind: 'equipment', amountCents: -35000, label: 'Shelving' },
  ];
  const data = gameData({ staff: [], empire: { businesses: { spaza_shop: rec }, log } });
  const d = decodeSave(encodeSave(data, { savedAt: T0, lastActiveAt: T0, sessionId: 's' }));
  assert.ok(d.ok, d.reason);
  const e = normaliseEmpire(d.save.data.empire);
  assert.deepEqual(e.businesses.spaza_shop, rec);
  assert.deepEqual(e.log, log);
});

test('a save with an unknown business status is rejected as invalid', () => {
  const data = gameData({ empire: { businesses: { spaza_shop: spazaRecord({ status: 'haunted' }) }, log: [] } });
  assert.equal(decodeSave(encodeSave(data, { savedAt: T0, lastActiveAt: T0, sessionId: 'x' })).reason, 'invalid');
});

test('ownership is fitted to the catalogue on load', () => {
  const e = normaliseEmpire({ businesses: {
    spaza_shop: { plotId: 'lot_spaza', upgrades: ['second_fridge', 'gold_till'], openedDay: 2, equipment: ['shelving', 'laser_till'] },
    space_station: { plotId: 'x', upgrades: [] },
  } });
  assert.deepEqual(Object.keys(e.businesses), ['spaza_shop']);
  assert.deepEqual(e.businesses.spaza_shop.upgrades, [], 'unknown dropped; fridge without racks dropped');
  assert.deepEqual(e.businesses.spaza_shop.equipment, ['shelving'], 'unknown equipment dropped');
  const ok = normaliseEmpire({ businesses: { spaza_shop: { upgrades: ['second_fridge', 'storeroom_racks'] } } });
  assert.deepEqual(ok.businesses.spaza_shop, {
    plotId: 'lot_spaza', status: 'setup', purchasedDay: 1, openedDay: null, level: 1,
    upgrades: ['storeroom_racks', 'second_fridge'], equipment: [], condition: {}, costs: { ...ZERO_COSTS }, ...NOTHING_OWED,
  });
  assert.deepEqual(ok.log, []);
});

test('ledger is fitted to the current catalogue on load', () => {
  const b = JSON.parse(JSON.stringify(business()));
  delete b.products.rice;
  b.products.caviar = { shelf: 5, store: 5, avgCostCents: 100, soldTotal: 0, warned: '' };
  b.products.bread.shelf = 999;
  b.products.milk.store = 2.7;
  delete b.customerStats;
  const n = normaliseBusiness(DEF, b);
  assert.deepEqual(Object.keys(n.products).sort(), DEF.products.map(p => p.id).sort());
  assert.equal(n.products.rice.shelf + n.products.rice.store, 0);
  const bread = DEF.products.find(p => p.id === 'bread');
  assert.equal(n.products.bread.shelf, bread.shelfCap);
  assert.equal(n.products.bread.store, b.products.bread.store + 999 - bread.shelfCap, 'overflow goes to the storeroom');
  assert.equal(n.products.milk.store, 2);
  assert.equal(n.customerStats.arrived, 0);
  assert.equal(n.customerStats.lost.too_dear, 0);
});

test('a restored ledger keeps trading and still rejects old transaction ids', () => {
  const b = business();
  const wallet = { cents: 0 };
  const first = sellBasket(DEF, b, wallet, newTxId(b), [{ id: 'bread', qty: 1 }]);
  assert.ok(first.ok);
  const text = encodeSave(gameData({ business: b }), { savedAt: T0, lastActiveAt: T0, sessionId: 'a' });
  const loaded = normaliseBusiness(DEF, decodeSave(text).save.data.business);
  assert.equal(sellBasket(DEF, loaded, wallet, first.txId, [{ id: 'bread', qty: 1 }]).reason, 'duplicate_transaction');
  const next = sellBasket(DEF, loaded, wallet, newTxId(loaded), [{ id: 'bread', qty: 1 }]);
  assert.ok(next.ok);
  assert.notEqual(next.txId, first.txId);
});

// ─── Time away ─────────────────────────────────────────────

test('time away is capped at 8 hours', () => {
  const w = awayWindow(T0, T0 + 20 * HOUR, OFFLINE);
  assert.equal(w.countedMs, 8 * HOUR);
  assert.ok(w.capped);
  assert.ok(!w.tooShort);
  const a = trade(business(), toCents(5000), awayWindow(T0, T0 + 20 * HOUR, OFFLINE).countedMs);
  const b = trade(business(), toCents(5000), 8 * HOUR);
  assert.deepEqual(a.summary, b.summary, '20 h away pays exactly what 8 h pays');
});

test('clock moved backwards or a short break earns nothing', () => {
  const back = awayWindow(T0, T0 - 5 * HOUR, OFFLINE);
  assert.equal(back.countedMs, 0);
  assert.ok(back.tooShort);
  assert.ok(awayWindow(T0, T0 + 60 * 1000, OFFLINE).tooShort);
  assert.ok(awayWindow(NaN, T0, OFFLINE).tooShort);
});

test('no stock: no customers served, no revenue, no wages charged', () => {
  const b = business({ stocked: false });
  const r = trade(b, toCents(5000), 8 * HOUR);
  assert.equal(r.summary.revenueCents, 0);
  assert.equal(r.summary.served, 0);
  assert.equal(r.summary.expensesCents, 0);
  assert.equal(r.walletCents, toCents(5000));
  assert.equal(r.stopped, 'sold_out');
});

test('takings come only from stock actually sold, and cash adds up exactly', () => {
  const b = business();
  const before = { units: units(b), value: inventoryValueCents(DEF, b), revenue: b.lifetime.revenueCents };
  const wallet = toCents(5000);
  const r = trade(b, wallet, 8 * HOUR);
  const s = r.summary;
  assert.ok(s.served > 0 && s.revenueCents > 0);
  assert.equal(before.units - units(b), s.unitsSold, 'every unit sold left the shop');
  assert.equal(before.value - inventoryValueCents(DEF, b), s.cogsCents, 'COGS equals stock value used');
  assert.equal(b.lifetime.revenueCents - before.revenue, s.revenueCents);
  assert.equal(r.walletCents - wallet, s.revenueCents - s.expensesCents);
  assert.equal(s.netCashCents, s.revenueCents - s.expensesCents);
  assert.equal(s.customers, s.served + s.lost);
  assert.equal(b.customerStats.arrived, s.customers);
});

test('every day that closes is charged wages and rent and counted', () => {
  const b = business();
  let calls = 0;
  const r = trade(b, toCents(5000), 8 * HOUR, { endDay: () => { calls++; return COSTS_PER_DAY; } });
  assert.equal(r.summary.daysClosed, 8, 'one game day per hour away');
  assert.equal(calls, 8);
  assert.equal(r.summary.expensesCents, 8 * COSTS_PER_DAY);
  assert.equal(b.stats.daysClosed, 8);
  assert.ok(b.yesterday && b.yesterday.expensesCents === COSTS_PER_DAY);
  assert.equal(r.endDayTicks, 0);
});

test('a part day carries over into the live day', () => {
  const r = trade(business(), toCents(5000), 2.5 * HOUR, { startDayTicks: 0 });
  assert.equal(r.summary.daysClosed, 2);
  assert.ok(Math.abs(r.endDayTicks - 300) < 1e-6);
  const r2 = trade(business(), toCents(5000), 0.5 * HOUR, { startDayTicks: 450 });
  assert.equal(r2.summary.daysClosed, 1, 'a day already 3/4 done closes');
  assert.ok(Math.abs(r2.endDayTicks - 150) < 1e-6);
});

test('the shop closes when cash runs out', () => {
  const r = trade(business(), toCents(50), 8 * HOUR, { perDay: 0 });
  assert.equal(r.stopped, 'no_cash');
  assert.equal(r.summary.daysClosed, 1);
  assert.equal(r.walletCents, toCents(50) - COSTS_PER_DAY);
});

test('the shop stops trading when it sells out mid-way', () => {
  const b = business({ stocked: false });
  const w = { cents: toCents(1000) };
  purchaseStock(DEF, b, w, 'bread', 3);
  const r = trade(b, toCents(5000), 8 * HOUR, { perDay: 40 });
  assert.equal(r.stopped, 'sold_out');
  assert.ok(r.summary.unitsSold <= 3);
  assert.ok(r.summary.tradedHours < 8);
  assert.equal(units(b), 0);
});

test('a whole day without a sale closes the shop', () => {
  // Stock on the shelves, but every customer only browses.
  const browsers = { ...DEF, customers: { ...DEF.customers, justLookingChance: 1 } };
  const r = trade(business(), toCents(5000), 8 * HOUR, { perDay: 6, def: browsers });
  assert.equal(r.stopped, 'no_sales');
  assert.equal(r.summary.daysClosed, 1);
  assert.equal(r.summary.served, 0);
  assert.equal(r.summary.expensesCents, COSTS_PER_DAY, 'one day of wages, not eight');
});

test('a part day at the start cannot close the shop for no sales', () => {
  const browsers = { ...DEF, customers: { ...DEF.customers, justLookingChance: 1 } };
  const r = trade(business(), toCents(5000), 8 * HOUR, { startDayTicks: 599, perDay: 6, def: browsers });
  assert.equal(r.stopped, 'no_sales');
  assert.equal(r.summary.daysClosed, 2, 'the part day closes, then one full day without sales');
});

test('away demand follows measured live demand, below live play', () => {
  const b = business({ liveDays: 4, arrivals: 40 });           // 10 a day live
  assert.equal(awayCustomersPerDay(DEF, b, 50, OFFLINE, DAY_TICKS), 10 * OFFLINE.awayEfficiency);
  const busy = business({ liveDays: 1, arrivals: 500 });       // capped by reputation
  assert.equal(awayCustomersPerDay(DEF, busy, 25, OFFLINE, DAY_TICKS), DEF.customers.perDay * 0.5 * OFFLINE.awayEfficiency);
  const fresh = business({ liveDays: 0.2, arrivals: 9 });      // too little history
  assert.equal(awayCustomersPerDay(DEF, fresh, 50, OFFLINE, DAY_TICKS), OFFLINE.fallbackPerDay * OFFLINE.awayEfficiency);
});

test('same seed, same result (settlement is deterministic given the rng)', () => {
  assert.deepEqual(trade(business(), 0, 5 * HOUR, { seed: 99 }).summary, trade(business(), 0, 5 * HOUR, { seed: 99 }).summary);
});

// ─── Duplicate settlement ──────────────────────────────────

test('save → load → settle → save → load pays time away once', () => {
  const start = encodeSave(gameData({ money: 3000 }), { savedAt: T0, lastActiveAt: T0, sessionId: 'a' });
  const first = loadSettleSave(start, T0 + 3 * HOUR);
  assert.ok(first.summary && first.summary.revenueCents > 0);
  const money1 = first.data.money;
  // Reload at once (app restart): nothing more to pay.
  const second = loadSettleSave(first.text, T0 + 3 * HOUR + 30 * 1000);
  assert.equal(second.summary, null);
  assert.equal(second.data.money, money1);
  // The settlement and the new stamp are in the same save.
  assert.equal(decodeSave(first.text).save.lastActiveAt, T0 + 3 * HOUR);
});

test('clock wound back and forward again cannot repeat a payment', () => {
  const start = encodeSave(gameData(), { savedAt: T0, lastActiveAt: T0, sessionId: 'a' });
  const real = loadSettleSave(start, T0 + 8 * HOUR);                  // genuine 8 h
  const back = loadSettleSave(real.text, T0 + 1 * HOUR);              // clock set back 7 h
  assert.equal(back.summary, null);
  assert.equal(decodeSave(back.text).save.lastActiveAt, T0 + 8 * HOUR, 'stamp never moves back');
  const forward = loadSettleSave(back.text, T0 + 8 * HOUR + 60 * 1000); // clock restored
  assert.equal(forward.summary, null, 'the same 8 hours are not paid again');
});

// ─── Several businesses (v6) ───────────────────────────────

function kotaLedger() {
  const L = createFoodLedger(KOTA, 'kota_takeaway');
  buyIngredients(KOTA, L, { cents: toCents(5000) }, 'bread_quarter', 20);
  L.customerStats = { arrived: 4, served: 3, lost: { out_of_stock: 1, budget: 0, not_on_menu: 0, impatient: 0, closed: 0 } };
  L.stats = { daysClosed: 2, profitableDays: 1, expensesCents: 30000, costs: { wagesCents: 20000, rentCents: 5000, utilitiesCents: 5000, upkeepCents: 0, maintenanceCents: 0 } };
  L.demand = { ticks: 1200, arrivals: 30 };
  L.history = [];
  return L;
}

test('v5 save: staff work for the one business and there are no other ledgers', () => {
  const v5 = gameData();
  delete v5.ledgers;
  delete v5.staff[0].businessId;
  const body = JSON.stringify(v5);
  const d = decodeSave(JSON.stringify({ format: SAVE_FORMAT, version: 5, savedAt: T0, lastActiveAt: T0, checksum: checksum(body), data: v5 }));
  assert.ok(d.ok, d.reason);
  assert.equal(d.migratedFrom, 5);
  assert.deepEqual(d.save.data.ledgers, {});
  assert.equal(d.save.data.staff[0].businessId, 'spaza_shop');
  const none = gameData({ business: null, staff: [] });
  delete none.ledgers;
  const b2 = JSON.stringify(none);
  const d2 = decodeSave(JSON.stringify({ format: SAVE_FORMAT, version: 5, savedAt: T0, checksum: checksum(b2), data: none }));
  assert.ok(d2.ok, d2.reason);
  assert.deepEqual(d2.save.data.ledgers, {});
});

test('a kota ledger and its cook round-trip next to the spaza', () => {
  const data = gameData({
    ledgers: { kota_takeaway: kotaLedger() },
    staff: [...gameData().staff, { roleKey: 'kota_cook', name: 'Sipho', characterId: 'emp_kota_cook', stationRoom: 'kota_kitchen', businessId: 'kota_takeaway', salary: 130, mood: 0.8, energy: 0.9, skill: 0.4 }],
  });
  const d = decodeSave(encodeSave(data, { savedAt: T0, lastActiveAt: T0, sessionId: 'k' }));
  assert.ok(d.ok, d.reason);
  assert.deepEqual(d.save.data, JSON.parse(JSON.stringify(data)));
  const L = normaliseFoodLedger(KOTA, 'kota_takeaway', d.save.data.ledgers.kota_takeaway);
  assert.deepEqual(L, JSON.parse(JSON.stringify(data.ledgers.kota_takeaway)));
});

test('a food ledger is fitted to the current menu and ingredients on load', () => {
  const raw = JSON.parse(JSON.stringify(kotaLedger()));
  delete raw.ingredients.egg;
  raw.ingredients.caviar = { store: 5, avgCostCents: 100, usedTotal: 0, warned: '' };
  raw.ingredients.atchar.store = 2.7;
  delete raw.menu.cold_drink;
  delete raw.customerStats;
  const L = normaliseFoodLedger(KOTA, 'kota_takeaway', raw);
  assert.deepEqual(Object.keys(L.ingredients), KOTA.ingredients.map(g => g.id));
  assert.equal(L.ingredients.egg.store, 0);
  assert.equal(L.ingredients.egg.avgCostCents, toCents(2.6));
  assert.equal(L.ingredients.atchar.store, 2);
  assert.equal(L.ingredients.bread_quarter.store, 20);
  assert.deepEqual(L.menu.cold_drink, { soldTotal: 0 });
  assert.equal(L.customerStats.served, 0);
});

test('a damaged food ledger is rejected as invalid', () => {
  for (const bad of [{ kind: 'shop' }, { ingredients: null }, { nextTxId: 0 }]) {
    const data = gameData({ ledgers: { kota_takeaway: { ...kotaLedger(), ...bad } } });
    assert.equal(decodeSave(encodeSave(data, { savedAt: T0, lastActiveAt: T0, sessionId: 'x' })).reason, 'invalid', JSON.stringify(bad));
  }
  const data = gameData({ ledgers: { kota_takeaway: kotaLedger() } });
  data.ledgers.kota_takeaway.ingredients.egg.store = -1;
  assert.equal(decodeSave(encodeSave(data, { savedAt: T0, lastActiveAt: T0, sessionId: 'x' })).reason, 'invalid');
  assert.equal(decodeSave(encodeSave(gameData({ ledgers: null }), { savedAt: T0, lastActiveAt: T0, sessionId: 'x' })).reason, 'invalid');
});

test('time away: the wallet pays every business, the shop ledger books only its own costs', () => {
  const kotaCosts = toCents(195);
  const b = business();
  const r = trade(b, toCents(5000), 8 * HOUR, {
    perDay: 0,
    endDay: () => ({ chargeCents: COSTS_PER_DAY + kotaCosts, ledgerCents: COSTS_PER_DAY }),
  });
  assert.equal(r.summary.daysClosed, 1);
  assert.equal(r.walletCents, toCents(5000) - COSTS_PER_DAY - kotaCosts);
  assert.equal(r.summary.expensesCents, COSTS_PER_DAY + kotaCosts);
  assert.equal(b.yesterday.expensesCents, COSTS_PER_DAY);
  assert.equal(b.stats.expensesCents, COSTS_PER_DAY);
});

// ─── Food businesses while away ───────────────────────────

const KOTA_MENU = KOTA.menu.map(m => m.id);

function stockedKota() {
  const L = createFoodLedger(KOTA, 'kota_takeaway');
  const w = { cents: toCents(100000) };
  for (const g of KOTA.ingredients) buyIngredients(KOTA, L, w, g.id, g.storeCap || 60);
  L.customerStats = { arrived: 0, served: 0, lost: { out_of_stock: 0, budget: 0, not_on_menu: 0, impatient: 0, closed: 0 } };
  L.stats = { daysClosed: 0, profitableDays: 0, expensesCents: 0 };
  return L;
}

test('kitchen capacity: no cook or no menu means no orders; more cooks cook more', () => {
  assert.equal(kitchenOrdersPerDay(KOTA, 0, KOTA_MENU, DAY_TICKS), 0);
  assert.equal(kitchenOrdersPerDay(KOTA, 1, [], DAY_TICKS), 0);
  const one = kitchenOrdersPerDay(KOTA, 1, KOTA_MENU, DAY_TICKS);
  assert.ok(one > 0);
  assert.equal(kitchenOrdersPerDay(KOTA, 2, KOTA_MENU, DAY_TICKS), one * 2);
});

test('food trader: sales use the recipe, cost of sales and the live ledger', () => {
  const L = stockedKota();
  const usedBefore = Object.values(L.ingredients).reduce((t, g) => t + g.store, 0);
  const t = foodTrader({ def: KOTA, ledger: L, customersPerDay: 20, dayTicks: DAY_TICKS, onMenu: KOTA_MENU, rng: seeded(3) });
  const r = runAway({ traders: [t], walletCents: toCents(1000), countedMs: 1 * HOUR, startDayTicks: 0,
    dayTicks: DAY_TICKS, endDay: () => toCents(195), cfg: OFFLINE });
  assert.ok(t.stats.served > 0, 'some customers were served');
  assert.equal(t.stats.customers, t.stats.served + t.stats.lost);
  assert.equal(L.lifetime.sales, t.stats.served);
  assert.equal(L.lifetime.revenueCents, t.stats.revenueCents);
  assert.equal(L.customerStats.served, t.stats.served);
  const usedAfter = Object.values(L.ingredients).reduce((t2, g) => t2 + g.store, 0);
  assert.ok(usedAfter < usedBefore, 'ingredients were used');
  assert.ok(t.stats.cogsCents > 0 && t.stats.cogsCents < t.stats.revenueCents);
  assert.equal(r.walletCents, toCents(1000) + t.stats.revenueCents - toCents(195));
});

test('food trader: an empty storeroom sells nothing and stops the clock', () => {
  const L = createFoodLedger(KOTA, 'kota_takeaway');
  const t = foodTrader({ def: KOTA, ledger: L, customersPerDay: 20, dayTicks: DAY_TICKS, onMenu: KOTA_MENU, rng: seeded(1) });
  const r = runAway({ traders: [t], walletCents: toCents(1000), countedMs: 8 * HOUR, startDayTicks: 0,
    dayTicks: DAY_TICKS, endDay: () => toCents(195), cfg: OFFLINE });
  assert.equal(r.stopped, 'sold_out');
  assert.equal(r.daysClosed, 0);
  assert.equal(r.walletCents, toCents(1000));
});

test('shared clock: shop and kitchen trade together and each day is charged once', () => {
  const b = business();
  const L = stockedKota();
  const shop = shopTrader({ def: DEF, ledger: b, customersPerDay: 10, dayTicks: DAY_TICKS, rng: seeded(5) });
  const food = foodTrader({ def: KOTA, ledger: L, customersPerDay: 12, dayTicks: DAY_TICKS, onMenu: KOTA_MENU, rng: seeded(6) });
  let days = 0;
  const r = runAway({ traders: [shop, food], walletCents: toCents(2000), countedMs: 3 * HOUR, startDayTicks: 0,
    dayTicks: DAY_TICKS, cfg: OFFLINE,
    endDay: () => { days++; closeFoodDay(L, toCents(195)); return { chargeCents: toCents(315), ledgerCents: toCents(120) }; } });
  assert.equal(days, 3);
  assert.equal(r.daysClosed, 3);
  assert.ok(shop.stats.served > 0 && food.stats.served > 0);
  assert.equal(r.walletCents, toCents(2000) + shop.stats.revenueCents + food.stats.revenueCents - 3 * toCents(315));
  assert.equal(b.yesterday.expensesCents, toCents(120), 'the shop books only its own costs');
  assert.equal(b.stats.daysClosed, 3);
});

test('shared clock: one business selling out does not stop the other', () => {
  const b = business({ stocked: false });
  const L = stockedKota();
  const shop = shopTrader({ def: DEF, ledger: b, customersPerDay: 10, dayTicks: DAY_TICKS, rng: seeded(5) });
  const food = foodTrader({ def: KOTA, ledger: L, customersPerDay: 12, dayTicks: DAY_TICKS, onMenu: KOTA_MENU, rng: seeded(6) });
  const r = runAway({ traders: [shop, food], walletCents: toCents(2000), countedMs: 2 * HOUR, startDayTicks: 0,
    dayTicks: DAY_TICKS, cfg: OFFLINE, endDay: () => toCents(100) });
  assert.equal(shop.stopped, 'sold_out');
  assert.equal(shop.stats.customers, 0);
  assert.ok(food.stats.served > 0);
  assert.equal(r.daysClosed, 2);
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} passed`);
if (passed !== results.length) process.exit(1);
