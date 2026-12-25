// Unit tests for running out of cash: arrears, landlord closure, the
// bankruptcy countdown and the township loan (src/distress-rules.js).
// Run: node tools/distress-test.mjs

import assert from 'node:assert/strict';
import {
  settleCosts, arrearsStep, bankruptcyStep, arrearsTotal, emptyArrears, payLines,
  loanOffer, loanTerms, newLoan, collectInstalment, repayLoan, loanOwedCents,
} from '../src/distress-rules.js';
import { DISTRESS } from '../src/business-config.js';
import { SAVE_VERSION, migrate, normaliseEmpire } from '../src/save-format.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

const lines = (wages, rent, utilities = 0, upkeep = 0) => ({
  wagesCents: wages, rentCents: rent, utilitiesCents: utilities, upkeepCents: upkeep, maintenanceCents: 0,
});
const staff = (n = 1) => Array.from({ length: n }, (_, i) => ({ name: `S${i}`, mood: 0.7, unpaidDays: 0 }));

test('enough cash: everything is paid, nothing is owed', () => {
  const r = settleCosts(50000, { spaza_shop: lines(10000, 2500, 0, 1000) }, { spaza_shop: staff() });
  assert.equal(r.chargedCents, 13500);
  assert.deepEqual(r.paidLines.spaza_shop, lines(10000, 2500, 0, 1000));
  assert.equal(arrearsTotal(r.arrears.spaza_shop), 0);
  assert.equal(r.unpaidBusinesses.length, 0);
});

test('short of cash: bills are paid as far as cash goes, the rest is owed, cash never goes below zero', () => {
  const r = settleCosts(2000, { kota_takeaway: lines(14000, 2500, 3500, 0) }, { kota_takeaway: staff() });
  assert.equal(r.chargedCents, 2000, 'all the cash, no more');
  assert.equal(r.paidLines.kota_takeaway.rentCents, 2000);
  assert.equal(r.paidLines.kota_takeaway.utilitiesCents, 0);
  assert.deepEqual(r.arrears.kota_takeaway, { rentCents: 500, utilitiesCents: 3500, upkeepCents: 0 });
  assert.equal(r.paidLines.kota_takeaway.wagesCents, 0, 'wages unpaid');
  assert.deepEqual(r.unpaidBusinesses, ['kota_takeaway']);
});

test('earlier arrears are collected before today\'s bills, and booked on the day they are paid', () => {
  const owed = { spaza_shop: { rentCents: 3000, utilitiesCents: 0, upkeepCents: 500 } };
  const r = settleCosts(5000, { spaza_shop: lines(0, 2500) }, { spaza_shop: [] }, owed);
  assert.equal(r.arrearsPaidCents.spaza_shop, 3500);
  assert.equal(r.paidLines.spaza_shop.rentCents, 3000 + 1500, 'old rent plus part of today\'s');
  assert.equal(r.paidLines.spaza_shop.upkeepCents, 500);
  assert.deepEqual(r.arrears.spaza_shop, { rentCents: 1000, utilitiesCents: 0, upkeepCents: 0 });
  assert.equal(r.chargedCents, 5000);
});

test('negative cash is treated as none', () => {
  const r = settleCosts(-1000, { spaza_shop: lines(0, 2500) }, { spaza_shop: [] });
  assert.equal(r.chargedCents, 0);
  assert.equal(arrearsTotal(r.arrears.spaza_shop), 2500);
});

test('payLines pays in order and reports what is left', () => {
  const r = payLines(1200, { rentCents: 1000, utilitiesCents: 500, upkeepCents: 0 });
  assert.deepEqual(r.paid, { rentCents: 1000, utilitiesCents: 200, upkeepCents: 0 });
  assert.deepEqual(r.left, { rentCents: 0, utilitiesCents: 300, upkeepCents: 0 });
  assert.equal(r.cash, 0);
  assert.deepEqual(payLines(500, emptyArrears()).paid, emptyArrears());
});

test('the landlord closes a trading business after closeAfterDays closes in arrears, with warnings first', () => {
  let s = { days: 0 };
  for (let d = 1; d < DISTRESS.closeAfterDays; d++) {
    s = arrearsStep({ days: s.days, owedCents: 100, status: 'operational' });
    assert.equal(s.close, false, `day ${d}`);
    assert.equal(s.daysLeft, DISTRESS.closeAfterDays - d);
  }
  s = arrearsStep({ days: s.days, owedCents: 100, status: 'operational' });
  assert.equal(s.close, true);
  assert.equal(arrearsStep({ days: 5, owedCents: 100, status: 'setup' }).close, false, 'not trading: nothing to close');
  const cleared = arrearsStep({ days: 2, owedCents: 0, status: 'operational' });
  assert.equal(cleared.days, 0);
  assert.equal(cleared.cleared, true);
});

test('bankruptcy only after bankruptAfterDays closes owing money with nothing trading', () => {
  let b = { days: 0 };
  for (let d = 1; d < DISTRESS.bankruptAfterDays; d++) {
    b = bankruptcyStep({ days: b.days, owedCents: 5000, trading: 0, owned: 1 });
    assert.equal(b.bankrupt, false);
    assert.equal(b.daysLeft, DISTRESS.bankruptAfterDays - d);
  }
  assert.equal(bankruptcyStep({ days: b.days, owedCents: 5000, trading: 0, owned: 1 }).bankrupt, true);
  assert.equal(bankruptcyStep({ days: 6, owedCents: 5000, trading: 1, owned: 2 }).days, 0, 'one business trading resets it');
  assert.equal(bankruptcyStep({ days: 6, owedCents: 0, trading: 0, owned: 1 }).days, 0, 'nothing owed resets it');
  assert.equal(bankruptcyStep({ days: 0, owedCents: 0, trading: 0, owned: 0 }).atRisk, false, 'no business, no risk');
});

test('loan offer: up to half of what is invested, one loan at a time', () => {
  assert.equal(loanOffer({ investedCents: 100000 }).ok, false, 'R1,000 invested is too little');
  const o = loanOffer({ investedCents: 1200000 });
  assert.deepEqual(o.amounts, [100000, 200000, 500000]);
  assert.equal(loanOffer({ investedCents: 1e9, loan: newLoan(100000, 1) }).reason, 'has_loan');
});

test('loan terms: fixed fee, equal instalments', () => {
  const t = loanTerms(200000);
  assert.equal(t.feeCents, 30000);
  assert.equal(t.totalCents, 230000);
  assert.equal(t.instalmentCents, 57500);
  assert.equal(t.instalments, DISTRESS.loan.instalments);
});

test('instalments are collected on due days and the loan ends when repaid', () => {
  let loan = newLoan(200000, 10);
  assert.equal(collectInstalment(1e9, loan, 14).due, false, 'not due yet');
  let total = 0;
  for (let i = 0; i < DISTRESS.loan.instalments; i++) {
    const day = 10 + DISTRESS.loan.everyDays * (i + 1);
    const c = collectInstalment(1e9, loan, day);
    assert.equal(c.due, true);
    assert.equal(c.missed, false);
    total += c.paidCents;
    loan = c.loan;
  }
  assert.equal(loan, null);
  assert.equal(total, 230000, 'exactly principal plus fee');
});

test('a missed instalment adds a late fee and stays due', () => {
  const loan = newLoan(200000, 0);
  const c = collectInstalment(10000, loan, DISTRESS.loan.everyDays);
  assert.equal(c.missed, true);
  assert.equal(c.paidCents, 10000);
  const fee = Math.max(DISTRESS.loan.minLateFeeCents, Math.round(57500 * DISTRESS.loan.lateFeeShare));
  assert.equal(c.lateFeeCents, fee);
  assert.equal(c.loan.dueCents, 57500 - 10000 + fee);
  assert.equal(loanOwedCents(c.loan), 230000 + fee - 10000);
  assert.equal(c.loan.missed, 1);
  const next = collectInstalment(1e9, c.loan, DISTRESS.loan.everyDays * 2);
  assert.equal(next.paidCents, 57500 - 10000 + fee + 57500, 'arrears plus the next instalment');
  assert.equal(next.loan.missed, 0);
});

test('repaying early costs no more than what is owed', () => {
  const loan = newLoan(100000, 0);
  const part = repayLoan(loan, 50000);
  assert.equal(loanOwedCents(part.loan), 115000 - 50000);
  const all = repayLoan(part.loan, 1e9);
  assert.equal(all.paidCents, 65000);
  assert.equal(all.loan, null);
});

test('save v14: arrears and loan are cleaned; office debt becomes a township loan', () => {
  assert.equal(SAVE_VERSION, 15);
  const d = migrate({ debt: 3000, day: 12, empire: { businesses: {}, log: [] }, staff: [] }, 13);
  assert.equal(d.debt, 0);
  assert.equal(d.empire.loan.principalCents, 300000);
  assert.equal(d.empire.loan.feeCents, 0, 'no fee added to old debt');
  assert.equal(loanOwedCents(d.empire.loan), 300000);
  assert.equal(d.empire.loan.nextDueDay, 12 + DISTRESS.loan.everyDays);
  const none = migrate({ debt: 0, empire: { businesses: {}, log: [] } }, 13);
  assert.equal(none.empire.loan, null);
  const e = normaliseEmpire({
    businesses: { spaza_shop: { upgrades: [], status: 'operational', closedFor: 'arrears', arrears: { rentCents: -5, utilitiesCents: 250.4 } } },
    loan: { principalCents: 100000, feeCents: 15000, paidCents: 115000 },
    distress: { bankruptDays: 3 },
  });
  assert.deepEqual(e.businesses.spaza_shop.arrears, { rentCents: 0, utilitiesCents: 250, upkeepCents: 0 });
  assert.equal(e.businesses.spaza_shop.closedFor, null, 'only a closed business can be closed by the landlord');
  assert.equal(e.loan, null, 'a repaid loan is dropped');
  assert.equal(e.distress.bankruptDays, 3);
});

console.log(`\n${passed} distress tests passed.`);
