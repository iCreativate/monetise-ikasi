// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Estimates shown before a decision
// ═══════════════════════════════════════════════════════════════
// Pure functions (no G, no DOM). Every number is an estimate from the
// player's own figures (average sales so far, today's running costs); the
// UI labels it as one. Actual results come from the day close.

import { priceCents, unitCostCents, acceptChance, trafficFactor } from './pricing.js';

// Whole days of running costs that cash covers; null when nothing is due.
export function coverDays(cashCents, dailyCostCents) {
  if (!(dailyCostCents > 0)) return null;
  return Math.max(0, Math.floor(Math.max(0, cashCents) / dailyCostCents));
}

// Average units a day: everything sold (or used) since opening over the
// days traded, counting today's part day.
export function averagePerDay(total, daysTraded) {
  if (!(total > 0) || !(daysTraded > 0)) return 0;
  return total / daysTraded;
}

// How long stock lasts at `ratePerDay` and how much may spoil first.
// batches: [{ qty, daysLeft }] for perishables (a batch goes at the close
// when its daysLeft reaches 0); todayLeft: share of today still to trade.
// Sales take the oldest batch first (FIFO), as the game does.
// Stock that spoils never sells, so it does not count towards days left.
export function stockOutlook({ units, ratePerDay, batches = [], todayLeft = 1 }) {
  let sold = 0, spoil = 0, firstExpiry = null;
  const sorted = [...batches].filter(b => b.qty > 0).sort((a, b) => a.daysLeft - b.daysLeft);
  for (const b of sorted) {
    const window = Math.max(0, b.daysLeft - 1 + todayLeft);
    const canSell = Math.max(0, ratePerDay * window - sold);
    const sells = Math.min(b.qty, canSell);
    const lost = b.qty - sells;
    spoil += lost;
    sold += sells;
    if (lost > 0 && firstExpiry == null) firstExpiry = b.daysLeft;
  }
  const daysLeft = ratePerDay > 0 ? Math.max(0, units - spoil) / ratePerDay : null;
  return { daysLeft, spoilUnits: Math.round(spoil), spoilInDays: firstExpiry };
}

// The same after ordering `qty` more, delivered as one fresh batch.
export function orderOutlook({ units, qty, ratePerDay, batches = [], shelfLifeDays = 0, todayLeft = 1 }) {
  const after = shelfLifeDays ? [...batches, { qty, daysLeft: shelfLifeDays }] : batches;
  return stockOutlook({ units: units + qty, ratePerDay, batches: after, todayLeft });
}

// What one item's price does compared with the market (list) price.
// Footfall follows all of the business's prices together.
export function priceOutlook(def, item, ledger, per = 10) {
  const price = priceCents(item, ledger);
  const cost = unitCostCents(def, item);
  const share = acceptChance(def, item, ledger);
  const listLedger = { ...ledger, prices: { ...(ledger.prices || {}) } };
  delete listLedger.prices[item.id];
  const listPrice = priceCents(item, listLedger);
  const traffic = trafficFactor(def, ledger);
  return {
    priceCents: price, costCents: cost, share, traffic,
    buyers: per * share,
    grossCents: Math.round(per * share * (price - cost)),
    listGrossCents: Math.round(per * (listPrice - cost)),
  };
}

// Payroll and running costs before and after one more hire.
export function hireOutlook({ wageCents, payrollCents, dailyCostCents, cashCents }) {
  return {
    payrollCents, payrollAfterCents: payrollCents + wageCents,
    dailyCostCents, dailyCostAfterCents: dailyCostCents + wageCents,
    coverNow: coverDays(cashCents, dailyCostCents),
    coverAfter: coverDays(cashCents, dailyCostCents + wageCents),
  };
}

// Trading days until equipment slows work (below wornBelow) and breaks (0),
// wearing perDay + perSale × salesPerDay at each close as maintenance.js
// does. 0: already there. null: it is not wearing.
export function wearOutlook(condition, wear, salesPerDay, wornBelow) {
  const rate = (wear?.perDay || 0) + (wear?.perSale || 0) * Math.max(0, salesPerDay || 0);
  if (!(rate > 0)) return null;
  return {
    ratePerDay: rate,
    daysToWorn: condition < wornBelow ? 0 : Math.floor((condition - wornBelow) / rate) + 1,
    daysToBroken: condition <= 0 ? 0 : Math.ceil(condition / rate - 1e-9),
  };
}
