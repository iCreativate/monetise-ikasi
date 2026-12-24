// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Running out of cash (runtime)
// ═══════════════════════════════════════════════════════════════
// Applies distress-rules.js to G in township runs: the day close for every
// owned business (live in simulation.js and while away in save.js), paying
// arrears by hand, and the township loan. State lives in G.empire (each
// business's arrears, G.empire.loan, G.empire.distress) and is saved.

import { G } from './game.js';
import { GAME_UI } from './ui-config.js';
import { DISTRESS } from './business-config.js';
import { allCostLines } from './finance.js';
import { getCatalogEntry } from './business-registry.js';
import { ownedBusinessIds, getBusinessRecord, staffOf, logTransaction, isOperational, ledgerFor } from './empire.js';
import { removeStaff } from './business.js';
import { recordVacancy } from './automation.js';
import { toCents, fromCents } from './inventory.js';
import { formatMoney } from './format.js';
import { requestSave } from './save-events.js';
import {
  ARREARS_LINES, emptyArrears, arrearsTotal, payLines, settleCosts, arrearsStep, bankruptcyStep,
  loanOwedCents, loanOffer, loanTerms, newLoan, collectInstalment, repayLoan,
} from './distress-rules.js';

const D = () => GAME_UI.strings.distress;
const P = () => GAME_UI.strings.payroll;
const money = (cents) => formatMoney(fromCents(cents), { cents: cents % 100 !== 0 });
const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
const nameOf = (id) => getCatalogEntry(id)?.name || id;

export function arrearsOf(id) {
  return getBusinessRecord(id)?.arrears || emptyArrears();
}

export function businessArrearsCents(id) {
  return arrearsTotal(getBusinessRecord(id)?.arrears);
}

export function totalArrearsCents() {
  return ownedBusinessIds().reduce((t, id) => t + businessArrearsCents(id), 0);
}

export function getLoan() {
  return G.empire?.loan || null;
}

export function distressState() {
  const d = G.empire?.distress || { bankruptDays: 0 };
  const owed = totalArrearsCents();
  const ids = ownedBusinessIds();
  const trading = ids.filter(isOperational).length;
  const atRisk = ids.length > 0 && owed > 0 && trading === 0;
  return {
    owedCents: owed,
    bankruptDays: d.bankruptDays,
    atRisk,
    daysLeft: atRisk ? Math.max(1, DISTRESS.bankruptAfterDays - d.bankruptDays) : null,
  };
}

// The day close for every owned business. `cashCents` is the wallet now
// (live: G.money; away: the away wallet); the caller takes `chargeCents`
// from it. Returns the cost lines actually paid (for the books), notices
// to show ({ text, kind }) and whether the player is now bankrupt.
export function closeTownshipDay(cashCents, day) {
  const lines = allCostLines();
  const ids = Object.keys(lines);
  const staff = {};
  const arrears = {};
  for (const id of ids) {
    staff[id] = staffOf(id);
    arrears[id] = getBusinessRecord(id)?.arrears;
  }
  const s = settleCosts(cashCents, lines, staff, arrears);
  const notices = [];

  for (const p of s.paidStaff) p.staff.unpaidDays = 0;
  for (const u of s.unpaidStaff) {
    u.staff.unpaidDays = u.unpaidDays;
    u.staff.mood = u.mood;
  }
  for (const id of s.unpaidBusinesses) notices.push({ text: fill(P().unpaidToast, { business: nameOf(id) }), kind: 'warning' });
  for (const q of s.quitStaff) {
    removeStaff(q.staff);
    recordVacancy(q.businessId, q.staff.roleKey, q.staff.name);
    notices.push({ text: fill(P().quitToast, { name: q.staff.name, days: q.unpaidDays }), kind: 'error' });
  }

  for (const id of ids) {
    const rec = getBusinessRecord(id);
    // Arrears paid by hand during the day are booked with the day.
    for (const k of ARREARS_LINES) s.paidLines[id][k] += rec.arrearsPaidToday?.[k] || 0;
    rec.arrearsPaidToday = emptyArrears();
    rec.arrears = s.arrears[id];
    const owed = arrearsTotal(rec.arrears);
    const wasClosed = rec.closedFor === 'arrears';
    const step = arrearsStep({ days: rec.arrearsDays || 0, owedCents: owed, status: rec.status });
    rec.arrearsDays = step.days;
    if (step.close) {
      rec.status = 'closed';
      rec.closedFor = 'arrears';
      logTransaction(id, 'closed_arrears', 0);
      notices.push({ text: fill(D().closedToast, { business: nameOf(id), amount: money(owed) }), kind: 'error' });
    } else if (owed > 0 && !wasClosed) {
      const line = rec.status !== 'operational' ? D().owedIdleToast : step.daysLeft > 1 ? D().owedToast : D().owedLastToast;
      notices.push({ text: fill(line, { business: nameOf(id), amount: money(owed), days: step.daysLeft }), kind: 'warning' });
    } else if (owed === 0 && (step.cleared || wasClosed)) {
      rec.closedFor = null;
      notices.push({ text: fill(wasClosed ? D().clearedClosedToast : D().clearedToast, { business: nameOf(id) }), kind: 'success' });
    }
  }

  let cash = cashCents - s.chargedCents;
  const c = collectInstalment(cash, getLoan(), day);
  if (c.due) {
    const before = getLoan();
    G.empire.loan = c.loan;
    cash -= c.paidCents;
    if (c.missed) {
      notices.push({ text: fill(D().loanMissedToast, { paid: money(c.paidCents), due: money(Math.min(loanOwedCents(before), before.dueCents + before.instalmentCents)), fee: money(c.lateFeeCents) }), kind: 'error' });
    } else if (!c.loan) {
      notices.push({ text: D().loanDoneToast, kind: 'success' });
    } else {
      notices.push({ text: fill(D().loanPaidToast, { amount: money(c.paidCents), left: money(loanOwedCents(c.loan)) }), kind: 'info' });
    }
  }

  if (!G.empire.distress) G.empire.distress = { bankruptDays: 0 };
  const owedAll = ids.reduce((t, id) => t + businessArrearsCents(id), 0);
  const b = bankruptcyStep({
    days: G.empire.distress.bankruptDays, owedCents: owedAll,
    trading: ids.filter(isOperational).length, owned: ids.length,
  });
  G.empire.distress.bankruptDays = b.days;
  if (b.atRisk && !b.bankrupt) notices.push({ text: fill(D().bankruptWarnToast, { amount: money(owedAll), days: b.daysLeft }), kind: 'error' });

  // Every ledger closes right after this (live and away), so what went
  // unpaid rides on the open day into ledger.yesterday for the day report.
  for (const id of ids) {
    const t = ledgerFor(id)?.today;
    if (!t) continue;
    t.unpaid = {
      billsCents: s.newArrearsCents[id] || 0,
      owedCents: businessArrearsCents(id),
      wagesUnpaid: s.unpaidBusinesses.includes(id),
    };
  }

  return {
    chargeCents: cashCents - cash,
    costsCents: s.chargedCents,
    loanPaidCents: c.paidCents,
    bookedLines: s.paidLines,
    notices,
    bankrupt: b.bankrupt,
  };
}

// ─── Paying arrears by hand ───────────────────────────────

export function checkPayArrears(id) {
  const owed = businessArrearsCents(id);
  if (owed <= 0) return { ok: false, reason: 'nothing_owed' };
  const cash = Math.max(0, toCents(G.money));
  if (cash <= 0) return { ok: false, reason: 'insufficient_funds' };
  const payCents = Math.min(cash, owed);
  return { ok: true, owedCents: owed, payCents, leftCents: owed - payCents };
}

// Pays as much of a business's arrears as cash allows. Paid off in full,
// a business the landlord closed may reopen.
export function payArrears(id) {
  const check = checkPayArrears(id);
  if (!check.ok) return check;
  const rec = getBusinessRecord(id);
  const r = payLines(toCents(G.money), rec.arrears);
  const paid = arrearsTotal(r.paid);
  G.money -= fromCents(paid);
  rec.arrears = r.left;
  if (!rec.arrearsPaidToday) rec.arrearsPaidToday = emptyArrears();
  for (const k of ARREARS_LINES) rec.arrearsPaidToday[k] += r.paid[k];
  const cleared = arrearsTotal(r.left) === 0;
  if (cleared) {
    rec.arrearsDays = 0;
    rec.closedFor = null;
  }
  logTransaction(id, 'arrears_paid', -paid);
  G.uiDirty = true;
  requestSave('arrears_paid');
  return { ok: true, paidCents: paid, leftCents: arrearsTotal(r.left), cleared };
}

// ─── The township loan ────────────────────────────────────

export function investedCents() {
  let t = 0;
  for (const id of ownedBusinessIds()) {
    const c = getBusinessRecord(id)?.costs || {};
    t += (c.purchaseCents || 0) + (c.setupCents || 0) + (c.upgradesCents || 0) + (c.premisesCents || 0);
  }
  return t;
}

export function checkLoan() {
  const offer = loanOffer({ investedCents: investedCents(), loan: getLoan() });
  return { ...offer, terms: offer.amounts.map(loanTerms) };
}

export function takeLoan(principalCents) {
  const offer = checkLoan();
  if (!offer.ok) return offer;
  if (!offer.amounts.includes(principalCents)) return { ok: false, reason: 'invalid_amount' };
  G.empire.loan = newLoan(principalCents, G.day);
  G.money += fromCents(principalCents);
  logTransaction(null, 'loan', principalCents);
  G.uiDirty = true;
  requestSave('loan');
  return { ok: true, loan: G.empire.loan, terms: loanTerms(principalCents) };
}

export function checkRepayLoan(amountCents = Infinity) {
  const loan = getLoan();
  const owed = loanOwedCents(loan);
  if (owed <= 0) return { ok: false, reason: 'no_loan' };
  const cash = Math.max(0, toCents(G.money));
  const payCents = Math.min(owed, cash, amountCents);
  if (payCents <= 0) return { ok: false, reason: 'insufficient_funds' };
  return { ok: true, owedCents: owed, payCents, leftCents: owed - payCents };
}

// Pays up to `amountCents` (default: all that cash allows) off the loan now.
export function repayLoanNow(amountCents = Infinity) {
  const check = checkRepayLoan(amountCents);
  if (!check.ok) return check;
  const r = repayLoan(getLoan(), check.payCents);
  G.empire.loan = r.loan;
  G.money -= fromCents(r.paidCents);
  logTransaction(null, 'loan_repaid', -r.paidCents);
  G.uiDirty = true;
  requestSave('loan_repaid');
  return { ok: true, paidCents: r.paidCents, leftCents: loanOwedCents(r.loan) };
}
