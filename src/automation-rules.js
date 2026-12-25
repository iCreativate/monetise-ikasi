// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Automation rules
// ═══════════════════════════════════════════════════════════════
// Pure rules for the automation tiers (AUTOMATION in business-config.js):
// which tier can be bought next, which businesses are covered, the day's
// spending allowance and when an extra hire is justified. No game state is
// read here; automation.js applies the rules (docs/AUTOMATION.md).

import { AUTOMATION } from './business-config.js';

const toCents = rands => Math.round(rands * 100);

export function emptyAutomation() {
  return {
    tier: 0,
    on: true,
    budgetCents: toCents(AUTOMATION.defaultBudget),
    reserveCents: toCents(AUTOMATION.defaultReserve),
    branch: null,
    vacancies: [],
    last: null,
  };
}

// Tier n (1-based) or null.
export function tierDef(n) {
  return AUTOMATION.tiers[n - 1] || null;
}

export function hasTier(auto, id) {
  const n = AUTOMATION.tiers.findIndex(t => t.id === id) + 1;
  return n > 0 && (auto?.tier || 0) >= n;
}

// Whether the next tier can be bought. facts: { level, ownedCount, cashCents }
// reason: all_owned | level | owns | cant_afford
export function checkTierPurchase(auto, facts) {
  const n = (auto?.tier || 0) + 1;
  const tier = tierDef(n);
  if (!tier) return { ok: false, reason: 'all_owned' };
  const req = tier.requires || {};
  const costCents = toCents(tier.cost);
  if (req.level && facts.level < req.level) return { ok: false, reason: 'level', tier, n, costCents, need: req.level };
  if (req.owns && facts.ownedCount < req.owns) return { ok: false, reason: 'owns', tier, n, costCents, need: req.owns };
  if (facts.cashCents < costCents) {
    return { ok: false, reason: 'cant_afford', tier, n, costCents, shortfallCents: costCents - facts.cashCents };
  }
  return { ok: true, tier, n, costCents };
}

// The open businesses automation runs at: all of them with Multi-Branch,
// otherwise the chosen branch (or the first open business).
export function coveredBusinesses(auto, ownedIds, isOpen) {
  if (!auto?.on || !(auto.tier > 0)) return [];
  const open = ownedIds.filter(isOpen);
  if (hasTier(auto, 'multi_branch')) return open;
  if (auto.branch && open.includes(auto.branch)) return [auto.branch];
  if (auto.branch && ownedIds.includes(auto.branch)) return [];
  return open.slice(0, 1);
}

// What automation may spend today: the daily limit, but never below the
// reserve. limitedBy: budget | reserve
export function dayAllowance(auto, cashCents) {
  const aboveReserve = Math.max(0, cashCents - (auto.reserveCents || 0));
  const budget = Math.max(0, auto.budgetCents || 0);
  return aboveReserve < budget
    ? { leftCents: aboveReserve, limitedBy: 'reserve' }
    : { leftCents: budget, limitedBy: 'budget' };
}

// A hire counts one day's wage against the allowance and needs
// `hireWageDays` days of wages above the reserve.
export function canAffordHire(allowance, auto, cashCents, wageCents) {
  return wageCents <= allowance.leftCents
    && cashCents - (auto.reserveCents || 0) >= wageCents * AUTOMATION.hireWageDays;
}

// Extra hire: customers were lost yesterday and recent closed days made money.
// history: ledger.history rows ({ netCents }), newest last.
export function demandForHire(lostYesterday, history) {
  if ((lostYesterday || 0) < AUTOMATION.demandLostSales) return false;
  const days = (history || []).slice(-AUTOMATION.demandProfitDays);
  if (days.length < AUTOMATION.demandProfitDays) return false;
  return days.reduce((s, d) => s + (d.netCents || 0), 0) > 0;
}

export function serviceDue(condition) {
  return condition < AUTOMATION.serviceBelow;
}

// Adds a vacancy left by a quit; old ones and overflow drop off.
export function noteVacancy(auto, businessId, roleKey, day, name = null) {
  auto.vacancies = (auto.vacancies || [])
    .filter(v => day - v.day < AUTOMATION.vacancyDays)
    .concat({ businessId, roleKey, day, name: typeof name === 'string' ? name : null })
    .slice(-AUTOMATION.maxVacancies);
}
