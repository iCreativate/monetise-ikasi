#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Upgrade milestone rules test
// ═══════════════════════════════════════════════════════════════
// Pure checks for premises upgrade milestones (docs/GROWTH.md): every
// business category's requirements are configured, reachable and never
// revenue alone; each requirement is checked against the business's own
// figures; a reached milestone stays available; milestones are recorded
// once and survive a save.
// Run: node tools/milestone-test.mjs

import assert from 'node:assert/strict';
import {
  getCatalogEntry, getCatalog, isPlayable, premisesLevels, checkRequirements, premisesUpgradeCheck, workstationCapacity,
} from '../src/business-registry.js';
import {
  emptyMilestones, addMilestone, hasReached, readyMilestone, normaliseMilestones,
} from '../src/milestone-rules.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

const NON_REVENUE = ['customersServed', 'daysTrading', 'profitableDays', 'staff', 'fittings', 'recentProfit'];
const CATEGORIES = ['spaza_shop', 'kota_takeaway', 'barber_shop', 'car_wash', 'hair_salon'];

// A business that meets `req` exactly.
function exactly(req, extra = {}) {
  return {
    totalRevenue: 0, level: 1, owns: () => true,
    business: {
      revenue: req.businessRevenue || 0, served: req.customersServed || 0, daysTrading: req.daysTrading || 0,
      profitableDays: req.profitableDays || 0, staff: req.staff || 0, fittings: [...(req.fittings || [])],
      recentNetCents: n => ({ days: n, avgCents: 1 }),
      ...extra,
    },
  };
}

test('every business category has growth stages with milestone requirements', () => {
  for (const id of CATEGORIES) {
    const levels = premisesLevels(getCatalogEntry(id));
    assert.ok(levels.length >= 3, `${id}: at least three stages`);
    assert.equal(levels[0].cost, 0, `${id}: the first stage comes with the purchase`);
    for (const p of levels.slice(1)) {
      assert.ok(p.cost > 0, `${id} L${p.level}: costs money`);
      assert.ok(p.requires?.businessRevenue > 0, `${id} L${p.level}: own takings`);
      const others = NON_REVENUE.filter(k => p.requires[k]);
      assert.ok(others.length >= 3, `${id} L${p.level}: not revenue alone (${others.join(', ')})`);
    }
  }
  // Shisanyama is not in the catalogue yet (docs/GROWTH.md).
  assert.equal(getCatalogEntry('shisanyama'), null);
});

test('milestones get harder level by level', () => {
  for (const id of CATEGORIES) {
    const levels = premisesLevels(getCatalogEntry(id)).slice(1);
    for (let i = 1; i < levels.length; i++) {
      for (const k of ['businessRevenue', 'customersServed', 'daysTrading', 'profitableDays']) {
        assert.ok(levels[i].requires[k] > levels[i - 1].requires[k], `${id} L${levels[i].level} ${k}`);
      }
    }
  }
});

test('required fittings exist and can be bought before the level they unlock', () => {
  for (const id of CATEGORIES) {
    const entry = getCatalogEntry(id);
    const fittings = [...(entry.upgrades || []), ...(entry.equipment || [])];
    for (const p of premisesLevels(entry).slice(1)) {
      for (const f of p.requires.fittings || []) {
        const u = fittings.find(x => x.id === f);
        assert.ok(u, `${id} L${p.level}: ${f} exists`);
        assert.ok((u.minLevel || 1) < p.level, `${id} L${p.level}: ${f} is available at level ${u.minLevel || 1}`);
      }
    }
  }
});

test('required staff fit the workstations of the level before', () => {
  for (const id of CATEGORIES) {
    const entry = getCatalogEntry(id);
    const all = [...(entry.upgrades || []), ...(entry.equipment || [])];
    for (const p of premisesLevels(entry).slice(1)) {
      if (!p.requires.staff) continue;
      const level = p.level - 1;
      const owned = all.filter(u => (u.minLevel || 1) <= level).map(u => u.id);
      const places = Object.keys(entry.workstations || {}).reduce((t, k) => t + workstationCapacity(entry, k, { level, owned }), 0);
      assert.ok(places >= p.requires.staff, `${id} L${p.level}: ${p.requires.staff} staff in ${places} places`);
    }
  }
});

test('each requirement is checked on the business\'s own figures', () => {
  const req = premisesLevels(getCatalogEntry('kota_takeaway'))[2].requires;
  assert.equal(checkRequirements(req, exactly(req)).met, true, 'exactly met');
  const cases = {
    businessRevenue: { revenue: req.businessRevenue - 1 },
    customersServed: { served: req.customersServed - 1 },
    daysTrading: { daysTrading: req.daysTrading - 1 },
    profitableDays: { profitableDays: req.profitableDays - 1 },
    staff: { staff: req.staff - 1 },
    fitting: { fittings: req.fittings.slice(1) },
    recentProfit: { recentNetCents: n => ({ days: n, avgCents: -1 }) },
  };
  for (const [type, extra] of Object.entries(cases)) {
    const r = checkRequirements(req, exactly(req, extra));
    assert.equal(r.met, false, `${type} short`);
    assert.deepEqual(r.items.filter(i => !i.met).map(i => i.type), [type], `${type} is the only gap`);
  }
  // Empire-wide takings never stand in for the business's own.
  const rich = exactly(req, { revenue: 0 });
  rich.totalRevenue = 1e9;
  assert.equal(checkRequirements(req, rich).met, false);
});

test('recent profit needs enough closed days and a positive average', () => {
  const req = { recentProfit: 5 };
  const with_ = (days, avgCents) => checkRequirements(req, exactly({}, { recentNetCents: () => ({ days, avgCents }) }));
  assert.equal(with_(4, 5000).met, false, 'too few days');
  assert.equal(with_(5, 0).met, false, 'break-even is not a profit');
  assert.equal(with_(5, 1).met, true);
});

test('the next level is locked until its milestone, then held for the cash', () => {
  const entry = getCatalogEntry('barber_shop');
  const next = premisesLevels(entry)[1];
  const rec = { level: 1, openedDay: 1 };
  const short = exactly(next.requires, { served: next.requires.customersServed - 1 });
  assert.equal(premisesUpgradeCheck(entry, { record: rec, money: 1e9, facts: short }).reason, 'locked');
  const poor = premisesUpgradeCheck(entry, { record: rec, money: next.cost - 100, facts: exactly(next.requires) });
  assert.equal(poor.reason, 'cant_afford');
  assert.equal(poor.shortfall, 100);
  assert.equal(premisesUpgradeCheck(entry, { record: rec, money: next.cost, facts: exactly(next.requires) }).ok, true);
});

test('a reached milestone stays available when a figure dips later', () => {
  const entry = getCatalogEntry('spaza_shop');
  const next = premisesLevels(entry)[2];
  const rec = { level: 2, openedDay: 1 };
  const dipped = exactly(next.requires, { recentNetCents: n => ({ days: n, avgCents: -500 }) });
  assert.equal(premisesUpgradeCheck(entry, { record: rec, money: 1e9, facts: dipped }).reason, 'locked');
  const kept = premisesUpgradeCheck(entry, { record: rec, money: 1e9, facts: dipped, reached: true });
  assert.equal(kept.ok, true);
  assert.equal(kept.requirements.reached, true);
  assert.equal(premisesUpgradeCheck(entry, { record: rec, money: 0, facts: dipped, reached: true }).reason, 'cant_afford');
});

test('a milestone is recorded once and is ready until bought', () => {
  const s = emptyMilestones();
  const m = addMilestone(s, 'spaza_shop', 2, 9);
  assert.deepEqual(m, { businessId: 'spaza_shop', level: 2, day: 9, notified: false });
  assert.equal(addMilestone(s, 'spaza_shop', 2, 10), null, 'not twice');
  assert.equal(s.reached.length, 1);
  assert.ok(hasReached(s, 'spaza_shop', 2));
  assert.equal(readyMilestone(s, 'spaza_shop', 1), m, 'level 2 waits at level 1');
  assert.equal(readyMilestone(s, 'spaza_shop', 2), null, 'bought');
  assert.equal(readyMilestone(s, 'kota_takeaway', 1), null, 'per business');
});

test('saved milestones are cleaned: unknown businesses and levels go, notices stay seen', () => {
  const businesses = { spaza_shop: {}, barber_shop: {} };
  const levelsOf = id => premisesLevels(getCatalogEntry(id)).map(p => p.level);
  const raw = {
    reached: [
      { businessId: 'spaza_shop', level: 2, day: 4, notified: true },
      { businessId: 'spaza_shop', level: 2, day: 5, notified: false },
      { businessId: 'spaza_shop', level: 9, day: 5 },
      { businessId: 'spaza_shop', level: 1, day: 5 },
      { businessId: 'kota_takeaway', level: 2, day: 5 },
      { businessId: 'barber_shop', level: 3, day: 'x' },
      null,
    ],
  };
  assert.deepEqual(normaliseMilestones(raw, businesses, levelsOf), {
    reached: [
      { businessId: 'spaza_shop', level: 2, day: 4, notified: true },
      { businessId: 'barber_shop', level: 3, day: 1, notified: false },
    ],
  });
  assert.deepEqual(normaliseMilestones(undefined, businesses, levelsOf), emptyMilestones(), 'older saves start empty');
});

test('only the three playable businesses can reach a milestone today', () => {
  const playable = getCatalog().filter(isPlayable).map(e => e.id);
  assert.deepEqual(playable.sort(), ['barber_shop', 'kota_takeaway', 'spaza_shop']);
});

console.log(`milestone-test: ${passed} passed`);
