// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Running out of cash: arrears, closure, loans
// ═══════════════════════════════════════════════════════════════
// Pure rules (no G, no DOM) for township runs. At each day close:
//   1. arrears from earlier days are collected first, oldest bill type first;
//   2. today's rent, utilities and upkeep are paid as far as cash allows,
//      and the rest becomes arrears owed by that business;
//   3. wages are paid from what is left, all or nothing per business
//      (payroll.js: unpaid staff lose mood and quit after 3 days).
// Cash never goes below zero for running costs. A business with arrears for
// DISTRESS.closeAfterDays closes in a row is closed by the landlord until
// they are paid. Bankruptcy needs arrears with no business trading for
// DISTRESS.bankruptAfterDays closes in a row, so the player always has days
// to borrow, sell or pay. A loan is fixed-fee and taken only by choice.
// Books are on a cash basis: a cost is booked on the day it is paid.

import { DISTRESS } from './business-config.js';
import { settlePayroll } from './payroll.js';

export const ARREARS_LINES = ['rentCents', 'utilitiesCents', 'upkeepCents'];

export function emptyArrears() {
  return { rentCents: 0, utilitiesCents: 0, upkeepCents: 0 };
}

export function arrearsTotal(a) {
  if (!a) return 0;
  return ARREARS_LINES.reduce((t, k) => t + Math.max(0, a[k] || 0), 0);
}

const positive = (x) => (Number.isFinite(x) && x > 0 ? Math.round(x) : 0);

// Pays as much of `owed` (by line) as `cash` allows, in ARREARS_LINES order.
// Returns { paid (by line), cash left, owed left (by line) }.
export function payLines(cashCents, owed) {
  let cash = Math.max(0, cashCents);
  const paid = emptyArrears();
  const left = emptyArrears();
  for (const k of ARREARS_LINES) {
    const due = positive(owed?.[k]);
    const pay = Math.min(cash, due);
    paid[k] = pay;
    left[k] = due - pay;
    cash -= pay;
  }
  return { paid, cash, left };
}

// One day close for every owned business.
// costLinesById: { [id]: cost lines (inventory.js emptyCosts shape) }
// staffById:     { [id]: [{ mood, unpaidDays }] }
// arrearsById:   { [id]: arrears by line } from earlier days
// Returns what was paid (paidLines feed the books), the arrears after the
// close, and payroll's staff outcomes.
export function settleCosts(cashCents, costLinesById, staffById, arrearsById = {}) {
  const start = Math.max(0, cashCents);
  let cash = start;
  const ids = Object.keys(costLinesById);
  const paidLines = {};
  const arrears = {};
  const arrearsPaidCents = {};
  const newArrearsCents = {};

  for (const id of ids) {
    const r = payLines(cash, arrearsById[id]);
    cash = r.cash;
    paidLines[id] = { ...costLinesById[id], ...r.paid, wagesCents: 0 };
    arrears[id] = r.left;
    arrearsPaidCents[id] = arrearsTotal(r.paid);
  }
  for (const id of ids) {
    const r = payLines(cash, costLinesById[id]);
    cash = r.cash;
    for (const k of ARREARS_LINES) {
      paidLines[id][k] += r.paid[k];
      arrears[id][k] += r.left[k];
    }
    newArrearsCents[id] = arrearsTotal(r.left);
  }

  const wageLines = {};
  for (const id of ids) wageLines[id] = { wagesCents: positive(costLinesById[id].wagesCents) };
  const payroll = settlePayroll(cash, wageLines, staffById);
  let wagesPaid = 0;
  for (const id of ids) {
    paidLines[id].wagesCents = payroll.paidLines[id].wagesCents;
    wagesPaid += payroll.paidLines[id].wagesCents;
  }

  return {
    chargedCents: start - cash + wagesPaid,
    paidLines,
    arrears,
    arrearsPaidCents,
    newArrearsCents,
    unpaidBusinesses: payroll.unpaidBusinesses,
    paidStaff: payroll.paidStaff,
    unpaidStaff: payroll.unpaidStaff,
    quitStaff: payroll.quitStaff,
  };
}

// A business's arrears count after a close. `close` when the landlord
// closes it now; `cleared` when arrears it had are now paid off.
export function arrearsStep({ days = 0, owedCents = 0, status = 'operational' }) {
  if (owedCents <= 0) return { days: 0, close: false, cleared: days > 0, daysLeft: null };
  const next = days + 1;
  return {
    days: next,
    close: next >= DISTRESS.closeAfterDays && status === 'operational',
    cleared: false,
    daysLeft: Math.max(0, DISTRESS.closeAfterDays - next),
  };
}

// Bankruptcy countdown after a close. At risk while something is owed and
// no business is trading (all closed by the landlord, closed or in setup).
export function bankruptcyStep({ days = 0, owedCents = 0, trading = 0, owned = 0 }) {
  const atRisk = owned > 0 && owedCents > 0 && trading === 0;
  const next = atRisk ? days + 1 : 0;
  return {
    days: next,
    atRisk,
    bankrupt: next >= DISTRESS.bankruptAfterDays,
    daysLeft: atRisk ? Math.max(0, DISTRESS.bankruptAfterDays - next) : null,
  };
}

// ─── Loans ────────────────────────────────────────────────

export function loanOwedCents(loan) {
  if (!loan) return 0;
  return Math.max(0, loan.principalCents + loan.feeCents + loan.lateFeesCents - loan.paidCents);
}

// The amounts the player may borrow now: one loan at a time, at most
// DISTRESS.loan.maxShareOfInvested of what they have invested.
export function loanOffer({ investedCents = 0, loan = null }) {
  const L = DISTRESS.loan;
  if (loanOwedCents(loan) > 0) return { ok: false, reason: 'has_loan', amounts: [], maxCents: 0 };
  const maxCents = Math.floor(Math.max(0, investedCents) * L.maxShareOfInvested);
  const amounts = L.amountsCents.filter(a => a <= maxCents);
  if (!amounts.length) return { ok: false, reason: 'too_little_invested', amounts: [], maxCents, needCents: Math.ceil(L.amountsCents[0] / L.maxShareOfInvested) };
  return { ok: true, amounts, maxCents };
}

// The terms of a loan of `principalCents`, shown before the player agrees.
export function loanTerms(principalCents) {
  const L = DISTRESS.loan;
  const feeCents = Math.round(principalCents * L.feeShare);
  const totalCents = principalCents + feeCents;
  return {
    principalCents,
    feeCents,
    totalCents,
    instalments: L.instalments,
    instalmentCents: Math.ceil(totalCents / L.instalments),
    everyDays: L.everyDays,
  };
}

export function newLoan(principalCents, day) {
  const t = loanTerms(principalCents);
  return {
    principalCents,
    feeCents: t.feeCents,
    lateFeesCents: 0,
    paidCents: 0,
    instalmentCents: t.instalmentCents,
    dueCents: 0,
    nextDueDay: day + t.everyDays,
    takenDay: day,
    missed: 0,
  };
}

// At a day close: on a due day an instalment falls due (added to anything
// still due) and as much as cash allows is collected. What cannot be
// collected stays due, plus a late fee. Returns the updated loan (null once
// repaid), what was collected and whether a payment was missed.
export function collectInstalment(cashCents, loan, day) {
  if (!loan || day < loan.nextDueDay) return { loan, paidCents: 0, missed: false, lateFeeCents: 0, due: false };
  const L = DISTRESS.loan;
  const next = { ...loan };
  next.dueCents = Math.min(loanOwedCents(loan), loan.dueCents + loan.instalmentCents);
  const paid = Math.min(Math.max(0, cashCents), next.dueCents);
  next.paidCents += paid;
  next.dueCents -= paid;
  next.nextDueDay = loan.nextDueDay + L.everyDays;
  let lateFeeCents = 0;
  const missed = next.dueCents > 0;
  if (missed) {
    lateFeeCents = Math.max(L.minLateFeeCents, Math.round(loan.instalmentCents * L.lateFeeShare));
    next.lateFeesCents += lateFeeCents;
    next.dueCents += lateFeeCents;
    next.missed = loan.missed + 1;
  } else {
    next.missed = 0;
  }
  return { loan: loanOwedCents(next) > 0 ? next : null, paidCents: paid, missed, lateFeeCents, due: true };
}

// Pays up to `amountCents` off the loan now (any time, no penalty); what is
// due is cleared first.
export function repayLoan(loan, amountCents) {
  const owed = loanOwedCents(loan);
  const paid = Math.min(owed, Math.max(0, Math.round(amountCents)));
  if (!loan || paid <= 0) return { loan, paidCents: 0 };
  const next = { ...loan, paidCents: loan.paidCents + paid, dueCents: Math.max(0, loan.dueCents - paid) };
  if (next.dueCents === 0) next.missed = 0;
  return { loan: loanOwedCents(next) > 0 ? next : null, paidCents: paid };
}
