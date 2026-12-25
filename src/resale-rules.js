// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Selling stock and equipment back
// ═══════════════════════════════════════════════════════════════
// Pure rules (no G, no DOM). A recovery option the player chooses: stock
// that does not spoil goes back to the wholesaler at DISTRESS.resale
// .stockShare of what it cost; equipment is sold at .equipmentShare of its
// price, scaled by its condition.
//
// Books: stock sold back is a purchase return. The refund comes off the
// day's stock bought and the part not refunded is written off into cost of
// goods (like spoilage), so stock held = bought − cost of goods still holds
// and gross profit carries the loss. Equipment sold back is a capital
// return: the refund comes off the day's capital, never reaching profit.

import { DISTRESS } from './business-config.js';

export function stockResaleCents(unitCostCents, qty) {
  return Math.floor(Math.max(0, unitCostCents) * Math.max(0, qty) * DISTRESS.resale.stockShare);
}

// costRands: the equipment's price; condition 0-100.
export function equipmentResaleCents(costRands, condition) {
  const c = Math.max(0, Math.min(100, Number.isFinite(condition) ? condition : 100));
  return Math.round(Math.max(0, costRands) * 100 * DISTRESS.resale.equipmentShare * c / 100);
}

// Units of one item held: a shop product's shelf and storeroom, or a
// kitchen ingredient's storeroom.
export function heldUnits(state) {
  if (!state) return 0;
  return (state.shelf || 0) + (state.store || 0);
}

// Takes `qty` units of one item out of stock (storeroom first) and books
// the return. Mutates `ledger` and `state`; returns what moved.
export function sellBackStock(ledger, state, qty) {
  const units = Math.min(Math.max(0, Math.floor(qty)), heldUnits(state));
  if (units <= 0) return { ok: false, reason: 'nothing_to_sell' };
  const costCents = state.avgCostCents * units;
  const proceedsCents = stockResaleCents(state.avgCostCents, units);
  const fromStore = Math.min(state.store || 0, units);
  state.store -= fromStore;
  if (units > fromStore) state.shelf -= units - fromStore;
  const lossCents = costCents - proceedsCents;
  for (const day of [ledger.today, ledger.lifetime]) {
    day.purchasesCents -= proceedsCents;
    day.cogsCents += lossCents;
  }
  return { ok: true, units, costCents, proceedsCents, lossCents };
}

export function recordCapitalReturn(ledger, cents) {
  const c = Math.max(0, Math.round(cents));
  for (const day of [ledger.today, ledger.lifetime]) day.capitalCents = (day.capitalCents || 0) - c;
}
