// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Business finances (operating costs and history)
// ═══════════════════════════════════════════════════════════════
// What each owned business costs to run, line by line, and the figures
// its dashboard reports. The ledgers themselves (inventory.js for shops,
// kitchen.js for food businesses) book the money; this module only works
// out which costs belong to which business.
//
// Operating costs, charged once when a day closes:
//   wages      the business's own staff (the owner draws no wage)
//   rent       its premises rooms (ROOM_COSTS); the first room on the map is
//              free for the grace period, as in the office game
//   utilities  BUSINESSES[def].utilitiesPerDay (gas and power for fryers)
//   upkeep     running costs of owned upgrades and premises levels
// A business pays them while closed too; a business not owned pays nothing.
// A fifth line, maintenance, is paid when equipment is serviced
// (equipment.js) and booked with the others when the day closes.

import { G } from './game.js';
import { ROOM_COSTS, AGENT_SALARY, ECONOMY } from './config.js';
import { BUSINESSES, FINANCE } from './business-config.js';
import { getCatalogEntry, upgradeUpkeepPerDay, premisesUpkeepPerDay } from './business-registry.js';
import { ownedBusinessIds, ownedUpgrades, premisesLevelOf, staffOf, ledgerFor } from './empire.js';
import { getRoomInstances } from './map.js';
import { toCents, emptyCosts, costTotalCents, COST_LINES } from './inventory.js';

export { COST_LINES, costTotalCents };

// Today's operating costs of one owned business, in cents by line.
export function businessCostLines(id) {
  const lines = emptyCosts();
  const entry = getCatalogEntry(id);
  if (!entry || !G.empire?.businesses?.[id]) return lines;
  const rooms = getRoomInstances();
  const grace = G.day <= (ECONOMY.grace_period_days || 7);
  for (let i = 0; i < rooms.length; i++) {
    if (rooms[i].premisesOf !== id || (i === 0 && grace)) continue;
    lines.rentCents += toCents(ROOM_COSTS[rooms[i].typeKey] || 0);
  }
  for (const a of staffOf(id)) lines.wagesCents += toCents(a.salary ?? AGENT_SALARY[a.roleKey] ?? 0);
  lines.utilitiesCents = toCents(BUSINESSES[entry.playableDef]?.utilitiesPerDay || 0);
  lines.upkeepCents = toCents(upgradeUpkeepPerDay(entry, ownedUpgrades(id)) + premisesUpkeepPerDay(entry, premisesLevelOf(id)));
  return lines;
}

// Today's cost lines so far: what the close will charge plus servicing
// already paid today.
export function todayCostLines(id) {
  const lines = businessCostLines(id);
  lines.maintenanceCents = ledgerFor(id)?.today?.maintenanceCents || 0;
  return lines;
}

// { [id]: lines } for every owned business.
export function allCostLines() {
  const out = {};
  for (const id of ownedBusinessIds()) out[id] = businessCostLines(id);
  return out;
}

// What a township day costs in total, in rands (the day cycle charges this).
export function townshipDailyCosts() {
  let cents = 0;
  for (const lines of Object.values(allCostLines())) cents += costTotalCents(lines);
  return cents / 100;
}

// Closed days, newest last, and how the recent days compare.
// trend: 'up' | 'down' | 'flat' | null (fewer than two closed days)
export function businessHistory(id) {
  const rows = ledgerFor(id)?.history || [];
  const n = FINANCE.trendDays;
  const sum = (list, k) => list.reduce((t, x) => t + (x[k] || 0), 0);
  const recent = rows.slice(-n);
  const before = rows.slice(-2 * n, -n);
  let trend = null;
  if (rows.length >= 2) {
    const a = sum(recent, 'netCents') / recent.length;
    const b = before.length ? sum(before, 'netCents') / before.length : rows[rows.length - 2].netCents;
    const band = Math.max(100, Math.abs(b) * FINANCE.flatTrendShare);
    trend = a > b + band ? 'up' : a < b - band ? 'down' : 'flat';
  }
  const totals = {};
  for (const k of ['revenueCents', 'cogsCents', 'expensesCents', 'netCents', 'purchasesCents', 'capitalCents', ...COST_LINES]) {
    totals[k] = sum(rows, k);
  }
  return {
    rows,
    days: rows.length,
    recentDays: recent.length,
    recentNetCents: sum(recent, 'netCents'),
    profitableDays: rows.filter(x => x.netCents > 0).length,
    bestNetCents: rows.length ? Math.max(...rows.map(x => x.netCents)) : 0,
    worstNetCents: rows.length ? Math.min(...rows.map(x => x.netCents)) : 0,
    totals,
    trend,
  };
}
