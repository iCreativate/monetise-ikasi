#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Automation rules test
// ═══════════════════════════════════════════════════════════════
// Pure checks for src/automation-rules.js and the automation part of the
// save format (docs/AUTOMATION.md). Run: node tools/automation-test.mjs

import assert from 'node:assert/strict';
import { AUTOMATION } from '../src/business-config.js';
import {
  emptyAutomation, tierDef, hasTier, checkTierPurchase, coveredBusinesses, dayAllowance, canAffordHire,
  demandForHire, serviceDue, noteVacancy,
} from '../src/automation-rules.js';
import { SAVE_VERSION, migrate, normaliseEmpire, normaliseAutomation } from '../src/save-format.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

const auto = (patch = {}) => ({ ...emptyAutomation(), ...patch });
const facts = (patch = {}) => ({ level: 1, ownedCount: 1, cashCents: 1e9, ...patch });

test('four tiers in order, paid in game Rand only', () => {
  assert.deepEqual(AUTOMATION.tiers.map(t => t.id), ['basic_staff', 'smart_operations', 'advanced_business', 'multi_branch']);
  for (const t of AUTOMATION.tiers) {
    assert.ok(Number.isFinite(t.cost) && t.cost > 0, t.id);
    assert.ok(!('price' in t) && !('subscription' in t) && !('sku' in t), `${t.id}: no real-money fields`);
  }
  assert.equal(tierDef(1).id, 'basic_staff');
  assert.equal(tierDef(5), null);
});

test('a new game has no automation and default limits', () => {
  const a = emptyAutomation();
  assert.equal(a.tier, 0);
  assert.equal(a.on, true);
  assert.equal(a.budgetCents, AUTOMATION.defaultBudget * 100);
  assert.equal(a.reserveCents, AUTOMATION.defaultReserve * 100);
  assert.deepEqual(a.vacancies, []);
});

test('tiers are bought in order with their requirements and cash', () => {
  assert.equal(checkTierPurchase(auto(), facts({ ownedCount: 0 })).reason, 'owns');
  const first = checkTierPurchase(auto(), facts());
  assert.equal(first.ok, true);
  assert.equal(first.tier.id, 'basic_staff');
  assert.equal(first.costCents, AUTOMATION.tiers[0].cost * 100);
  const poor = checkTierPurchase(auto(), facts({ cashCents: 100 }));
  assert.equal(poor.reason, 'cant_afford');
  assert.equal(poor.shortfallCents, AUTOMATION.tiers[0].cost * 100 - 100);
  assert.equal(checkTierPurchase(auto({ tier: 1 }), facts({ level: 1 })).reason, 'level');
  assert.equal(checkTierPurchase(auto({ tier: 1 }), facts({ level: 4 })).tier.id, 'smart_operations');
  assert.equal(checkTierPurchase(auto({ tier: 2 }), facts({ level: 5 })).reason, 'level');
  assert.equal(checkTierPurchase(auto({ tier: 3 }), facts({ ownedCount: 1 })).reason, 'owns');
  assert.equal(checkTierPurchase(auto({ tier: 3 }), facts({ ownedCount: 2 })).ok, true);
  assert.equal(checkTierPurchase(auto({ tier: 4 }), facts()).reason, 'all_owned');
});

test('hasTier counts every tier up to the one owned', () => {
  const a = auto({ tier: 2 });
  assert.ok(hasTier(a, 'basic_staff') && hasTier(a, 'smart_operations'));
  assert.ok(!hasTier(a, 'advanced_business') && !hasTier(a, 'multi_branch'));
  assert.ok(!hasTier(auto(), 'basic_staff'));
});

test('only open businesses are covered; one branch until Multi-Branch', () => {
  const owned = ['spaza_shop', 'kota_takeaway'];
  const allOpen = () => true;
  assert.deepEqual(coveredBusinesses(auto(), owned, allOpen), [], 'no tier, nothing');
  assert.deepEqual(coveredBusinesses(auto({ tier: 3, on: false }), owned, allOpen), [], 'paused');
  assert.deepEqual(coveredBusinesses(auto({ tier: 3 }), owned, allOpen), ['spaza_shop']);
  assert.deepEqual(coveredBusinesses(auto({ tier: 3, branch: 'kota_takeaway' }), owned, allOpen), ['kota_takeaway']);
  const spazaClosed = id => id !== 'spaza_shop';
  assert.deepEqual(coveredBusinesses(auto({ tier: 3 }), owned, spazaClosed), ['kota_takeaway'], 'first open one');
  assert.deepEqual(coveredBusinesses(auto({ tier: 3, branch: 'spaza_shop' }), owned, spazaClosed), [], 'chosen branch closed');
  assert.deepEqual(coveredBusinesses(auto({ tier: 4 }), owned, allOpen), owned);
  assert.deepEqual(coveredBusinesses(auto({ tier: 4 }), owned, spazaClosed), ['kota_takeaway']);
});

test('the day allowance is the limit, but never below the reserve', () => {
  const a = auto({ budgetCents: 50000, reserveCents: 100000 });
  assert.deepEqual(dayAllowance(a, 1000000), { leftCents: 50000, limitedBy: 'budget' });
  assert.deepEqual(dayAllowance(a, 120000), { leftCents: 20000, limitedBy: 'reserve' });
  assert.deepEqual(dayAllowance(a, 50000), { leftCents: 0, limitedBy: 'reserve' });
});

test('a hire needs a day of wage in the allowance and several days above the reserve', () => {
  const a = auto({ reserveCents: 100000 });
  const wage = 10000;
  assert.equal(canAffordHire({ leftCents: 50000 }, a, 100000 + wage * AUTOMATION.hireWageDays, wage), true);
  assert.equal(canAffordHire({ leftCents: 50000 }, a, 100000 + wage * AUTOMATION.hireWageDays - 1, wage), false);
  assert.equal(canAffordHire({ leftCents: wage - 1 }, a, 1e9, wage), false);
});

test('an extra hire needs lost customers and recent profit', () => {
  const good = Array.from({ length: AUTOMATION.demandProfitDays }, () => ({ netCents: 1000 }));
  assert.equal(demandForHire(AUTOMATION.demandLostSales, good), true);
  assert.equal(demandForHire(AUTOMATION.demandLostSales - 1, good), false);
  assert.equal(demandForHire(10, good.slice(1)), false, 'too few closed days');
  assert.equal(demandForHire(10, good.map(() => ({ netCents: -1000 }))), false, 'losing money');
});

test('equipment is serviced below the threshold', () => {
  assert.equal(serviceDue(AUTOMATION.serviceBelow - 1), true);
  assert.equal(serviceDue(AUTOMATION.serviceBelow), false);
});

test('vacancies from quits expire and are capped', () => {
  const a = auto();
  noteVacancy(a, 'spaza_shop', 'shop_assistant', 1);
  noteVacancy(a, 'spaza_shop', 'spaza_cashier', 1 + AUTOMATION.vacancyDays);
  assert.deepEqual(a.vacancies.map(v => v.roleKey), ['spaza_cashier'], 'old one dropped');
  for (let i = 0; i < AUTOMATION.maxVacancies + 5; i++) noteVacancy(a, 'spaza_shop', 'shop_assistant', 20);
  assert.equal(a.vacancies.length, AUTOMATION.maxVacancies);
});

test('save v13: older saves gain default automation', () => {
  assert.equal(SAVE_VERSION, 13);
  const d = migrate({ empire: { businesses: {}, log: [] }, staff: [] }, 12);
  assert.deepEqual(d.empire.automation, emptyAutomation());
  const from11 = migrate({ empire: { businesses: {}, log: [] }, staff: [{ roleKey: 'shop_assistant' }] }, 11);
  assert.equal(from11.empire.automation.tier, 0);
  assert.equal(from11.staff[0].hiredDay, null);
});

test('saved automation is cleaned on load', () => {
  const businesses = { spaza_shop: {} };
  const clean = normaliseAutomation({
    tier: 9, on: 'yes', budgetCents: -5, reserveCents: 25000, branch: 'car_wash',
    vacancies: [{ businessId: 'spaza_shop', roleKey: 'shop_assistant', day: 3 }, { businessId: 'car_wash', roleKey: 'x', day: 3 }, 'junk'],
    last: { day: 4, businesses: ['spaza_shop'], actions: ['a'], spentCents: 1200, wagesCents: -1, heldBack: 'weird' },
  }, businesses);
  assert.equal(clean.tier, AUTOMATION.tiers.length);
  assert.equal(clean.on, true);
  assert.equal(clean.budgetCents, AUTOMATION.defaultBudget * 100);
  assert.equal(clean.reserveCents, 25000);
  assert.equal(clean.branch, null, 'not owned');
  assert.deepEqual(clean.vacancies, [{ businessId: 'spaza_shop', roleKey: 'shop_assistant', day: 3, name: null }]);
  assert.equal(clean.last.spentCents, 1200);
  assert.equal(clean.last.heldBack, null);
  assert.deepEqual(normaliseAutomation(null), emptyAutomation());
  const e = normaliseEmpire({ businesses: {}, log: [], automation: { tier: 2, on: false } });
  assert.equal(e.automation.tier, 2);
  assert.equal(e.automation.on, false);
});

console.log(`\nautomation-test: ${passed} passed`);
