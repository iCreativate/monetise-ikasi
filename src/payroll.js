// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Payroll, unpaid wages and low-cash warnings
// ═══════════════════════════════════════════════════════════════
// Pure rules. When cash cannot cover a business's daily wages at close,
// wages go unpaid instead of driving cash further negative for payroll:
// unpaid staff lose mood, work slower, and quit after 3 unpaid days.
// Books record only what was actually paid so cash and books reconcile.

import { PAYROLL } from './business-config.js';
import { CHARGED_LINES } from './inventory.js';

export function lowCashWarning(cashCents, dailyCostsCents) {
  if (dailyCostsCents <= 0) return { low: false, daysCover: Infinity };
  const daysCover = cashCents <= 0 ? 0 : cashCents / dailyCostsCents;
  return { low: daysCover < PAYROLL.warnDaysCover, daysCover };
}

export function unpaidSlowFactor(unpaidDays = 0) {
  return 1 + Math.max(0, unpaidDays) * PAYROLL.speedPenaltyPerDay;
}

// Settles daily charged costs across all owned businesses.
// costLinesByBusiness: { [id]: { wagesCents, rentCents, utilitiesCents, upkeepCents } }
// staffByBusiness:     { [id]: [{ id, name, mood, unpaidDays }] }
export function settlePayroll(cashCents, costLinesByBusiness, staffByBusiness) {
  const paidLines = {};
  let fixedCents = 0;
  for (const [id, lines] of Object.entries(costLinesByBusiness)) {
    const copy = { ...lines };
    paidLines[id] = copy;
    for (const k of CHARGED_LINES) if (k !== 'wagesCents') fixedCents += copy[k] || 0;
  }

  let availableForWages = cashCents - fixedCents;
  let wagesPaidCents = 0;
  const unpaidBusinesses = [];
  const unpaidStaff = [];
  const quitStaff = [];
  const paidStaff = [];

  for (const [id, lines] of Object.entries(paidLines)) {
    const wageBill = lines.wagesCents || 0;
    const staff = staffByBusiness[id] || [];
    if (wageBill <= 0 || availableForWages >= wageBill) {
      availableForWages -= wageBill;
      wagesPaidCents += wageBill;
      for (const s of staff) paidStaff.push({ businessId: id, staff: s });
    } else {
      lines.wagesCents = 0;
      unpaidBusinesses.push(id);
      for (const s of staff) {
        const nextDays = (s.unpaidDays || 0) + 1;
        const nextMood = Math.max(0.2, (s.mood ?? 0.7) - PAYROLL.moodDropPerDay);
        if (nextDays >= PAYROLL.quitAfterDays) {
          quitStaff.push({ businessId: id, staff: s, unpaidDays: nextDays });
        } else {
          unpaidStaff.push({ businessId: id, staff: s, unpaidDays: nextDays, mood: nextMood });
        }
      }
    }
  }

  return {
    chargedCents: fixedCents + wagesPaidCents,
    paidLines,
    unpaidBusinesses,
    paidStaff,
    unpaidStaff,
    quitStaff,
  };
}
