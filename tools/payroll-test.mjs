// Unit tests for payroll, unpaid wages and low-cash warnings (src/payroll.js).
// Run: node tools/payroll-test.mjs

import assert from 'node:assert/strict';
import { lowCashWarning, unpaidSlowFactor, settlePayroll } from '../src/payroll.js';
import { PAYROLL } from '../src/business-config.js';
import { SAVE_VERSION, migrate } from '../src/save-format.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

test('lowCashWarning triggers when cash covers fewer than 2 days of running costs', () => {
  assert.equal(lowCashWarning(50000, 12000).low, false); // 4.17 days
  assert.equal(lowCashWarning(24000, 12000).low, false); // exactly 2 days
  assert.equal(lowCashWarning(23999, 12000).low, true);  // < 2 days
  assert.equal(lowCashWarning(0, 12000).low, true);
  assert.equal(lowCashWarning(0, 0).low, false);
});

test('unpaidSlowFactor scales linearly with unpaidDays', () => {
  assert.equal(unpaidSlowFactor(0), 1);
  assert.equal(unpaidSlowFactor(1), 1 + PAYROLL.speedPenaltyPerDay);
  assert.equal(unpaidSlowFactor(2), 1 + 2 * PAYROLL.speedPenaltyPerDay);
});

test('settlePayroll pays everyone in full when cash covers all charged costs', () => {
  const lines = {
    spaza_shop: { wagesCents: 10000, rentCents: 2000, utilitiesCents: 0, upkeepCents: 0 },
  };
  const staff = {
    spaza_shop: [{ name: 'Thabo', mood: 0.6, unpaidDays: 1 }],
  };
  const r = settlePayroll(50000, lines, staff);
  assert.equal(r.chargedCents, 12000);
  assert.equal(r.paidLines.spaza_shop.wagesCents, 10000);
  assert.equal(r.unpaidBusinesses.length, 0);
  assert.equal(r.paidStaff.length, 1);
  assert.equal(r.quitStaff.length, 0);
});

test('settlePayroll leaves wages unpaid when cash is short, drops mood, and books 0 wages', () => {
  const lines = {
    spaza_shop: { wagesCents: 10000, rentCents: 2000, utilitiesCents: 0, upkeepCents: 0 },
  };
  const staff = {
    spaza_shop: [{ name: 'Thabo', mood: 0.8, unpaidDays: 0 }],
  };
  // Only R50 available: covers R20 rent, cannot cover R100 wages
  const r = settlePayroll(5000, lines, staff);
  assert.equal(r.chargedCents, 2000);
  assert.equal(r.paidLines.spaza_shop.wagesCents, 0);
  assert.deepEqual(r.unpaidBusinesses, ['spaza_shop']);
  assert.equal(r.unpaidStaff.length, 1);
  assert.equal(r.unpaidStaff[0].unpaidDays, 1);
  assert.equal(r.unpaidStaff[0].mood, 0.8 - PAYROLL.moodDropPerDay);
  assert.equal(r.quitStaff.length, 0);
});

test('staff quit after 3 consecutive unpaid days', () => {
  const lines = {
    spaza_shop: { wagesCents: 10000, rentCents: 2000, utilitiesCents: 0, upkeepCents: 0 },
  };
  const staff = {
    spaza_shop: [{ name: 'Thabo', mood: 0.3, unpaidDays: 2 }],
  };
  const r = settlePayroll(3000, lines, staff);
  assert.equal(r.unpaidStaff.length, 0);
  assert.equal(r.quitStaff.length, 1);
  assert.equal(r.quitStaff[0].staff.name, 'Thabo');
  assert.equal(r.quitStaff[0].unpaidDays, 3);
});

test('save v10 migrates to v11', () => {
  assert.equal(SAVE_VERSION, 11);
  assert.ok(migrate({ version: 10 }, 10));
});

console.log(`\n${passed} payroll tests passed.`);
