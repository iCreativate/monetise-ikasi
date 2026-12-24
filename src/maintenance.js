// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Equipment wear and servicing (rules)
// ═══════════════════════════════════════════════════════════════
// Pure functions, no game state. Condition runs from 100 (new or just
// serviced) to 0 (broken). It drops every trading day, more on busy days.
// Below MAINTENANCE.wornBelow the work the item is used for ('service' at
// the counter, 'cooking' in the kitchen) slows down; at 0 it is broken: an
// item that `needs` it cannot be sold, and work it only slows runs at
// brokenSlow. A service restores 100 for a call-out plus a cost per point.
// The runtime (conditions in G.empire, effects, the service action) is in
// equipment.js.

import { MAINTENANCE } from './business-config.js';

const M = MAINTENANCE;

// An equipment entry's wear numbers, with defaults from its cost.
export function wearOf(equipment) {
  const w = equipment?.wear || {};
  const d = M.defaults;
  const cost = equipment?.cost || 0;
  return {
    perDay: w.perDay ?? d.perDay,
    perSale: w.perSale ?? d.perSale,
    callOut: w.callOut ?? Math.max(d.minCallOut, Math.round(cost * d.callOutShare)),
    perPoint: w.perPoint ?? Math.round(cost * d.pointShare * 100) / 100,
    slows: w.slows || null,
  };
}

export function clampCondition(c) {
  return Number.isFinite(c) ? Math.max(0, Math.min(100, c)) : 100;
}

// Condition after one trading day with `sales` sales.
export function wearDay(condition, wear, sales = 0) {
  return clampCondition(condition - wear.perDay - wear.perSale * Math.max(0, sales));
}

export function conditionStatus(condition) {
  if (condition <= 0) return 'broken';
  if (condition < M.wornBelow) return 'worn';
  return 'good';
}

// Multiplier on the time work takes: 1 at wornBelow and above, rising to
// slowAtZero as condition nears 0; brokenSlow once broken.
export function slowFactor(condition) {
  if (condition <= 0) return M.brokenSlow;
  if (condition >= M.wornBelow) return 1;
  return 1 + (M.slowAtZero - 1) * (M.wornBelow - condition) / M.wornBelow;
}

// Cost to restore 100, in cents; 0 when nothing to restore.
export function serviceCostCents(condition, wear) {
  const points = 100 - clampCondition(condition);
  if (points <= 0) return 0;
  return Math.round((wear.callOut + wear.perPoint * points) * 100);
}
