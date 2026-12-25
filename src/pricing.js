// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Prices the player sets, and how customers react
// ═══════════════════════════════════════════════════════════════
// Pure functions in cents. A business's own prices live in its ledger
// (`ledger.prices { itemId: cents }`, saved); an item without one sells at
// its catalogue ("list") price. Items are shop products (`wholesale`) or
// menu items (`recipe` of ingredients).
//
// Customers react three ways (numbers in PRICING):
//   - above the list price, each wanted item is bought only if the
//     customer's own roll is below (list / price) ^ elasticity;
//   - footfall follows the shop's average price level;
//   - reputation per paid customer rises with fair prices and falls with
//     dear ones.

import { PRICING } from './business-config.js';

const cents = (rands) => Math.round(Number(rands) * 100);

export function listPriceCents(item) {
  return cents(item.price);
}

export function priceCents(item, ledger) {
  const v = ledger?.prices?.[item.id];
  return Number.isInteger(v) && v > 0 ? v : listPriceCents(item);
}

// Lowest and highest price allowed, in whole steps.
export function priceRange(item) {
  const list = listPriceCents(item);
  const step = PRICING.stepCents;
  const min = Math.max(step, Math.ceil(list * PRICING.minShare / step) * step);
  const max = Math.max(min, Math.floor(list * PRICING.maxShare / step) * step);
  return { min, max, step, list };
}

export function clampPrice(item, value) {
  const { min, max, step } = priceRange(item);
  const n = Math.round(Number(value) / step) * step;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : listPriceCents(item);
}

// Sets one item's price (clamped to the range). The list price is stored
// as no entry, so a later catalogue change carries through.
export function setPrice(ledger, item, value) {
  if (!item || !Number.isFinite(Number(value))) return { ok: false, reason: 'invalid_price' };
  const p = clampPrice(item, value);
  if (!ledger.prices) ledger.prices = {};
  if (p === listPriceCents(item)) delete ledger.prices[item.id];
  else ledger.prices[item.id] = p;
  return { ok: true, priceCents: p };
}

// Market cost of one unit: wholesale for a product, the recipe's
// ingredients for a menu item.
export function unitCostCents(def, item) {
  if (item.wholesale != null) return cents(item.wholesale);
  let total = 0;
  for (const [gid, units] of Object.entries(item.recipe || {})) {
    const g = def.ingredients?.find(x => x.id === gid);
    if (g) total += cents(g.unitCost) * units;
  }
  return total;
}

export function elasticity(def, item) {
  if (Number.isFinite(item.elasticity)) return Math.max(PRICING.minElasticity, item.elasticity);
  const list = listPriceCents(item);
  const margin = list - unitCostCents(def, item);
  if (margin <= 0) return PRICING.minElasticity;
  return Math.max(PRICING.minElasticity, list / margin);
}

export function priceIndex(item, ledger) {
  const list = listPriceCents(item);
  return list > 0 ? priceCents(item, ledger) / list : 1;
}

// Share of customers who still take an item they came for: 1 at or below
// the list price.
export function acceptChance(def, item, ledger) {
  const index = priceIndex(item, ledger);
  return index <= 1 ? 1 : Math.pow(index, -elasticity(def, item));
}

function items(def) {
  return def.products || def.menu || [];
}

// The shop's price level: each item's price / list, weighted by demand.
export function priceLevel(def, ledger) {
  let w = 0, sum = 0;
  for (const it of items(def)) {
    const weight = it.demand ?? 1;
    w += weight;
    sum += weight * priceIndex(it, ledger);
  }
  return w > 0 ? sum / w : 1;
}

// Multiplier on customers arriving.
export function trafficFactor(def, ledger) {
  const level = priceLevel(def, ledger);
  if (level === 1) return 1;
  const [lo, hi] = PRICING.trafficRange;
  return Math.max(lo, Math.min(hi, Math.pow(level, -PRICING.trafficElasticity)));
}

// Multiplier on reputation earned by one paid basket or order:
// lines [{ id, qty }] priced from `find(id)`.
export function saleReputationFactor(lines, find, ledger) {
  let paid = 0, list = 0;
  for (const it of lines) {
    const item = find(it.id);
    if (!item) continue;
    paid += priceCents(item, ledger) * it.qty;
    list += listPriceCents(item) * it.qty;
  }
  if (list <= 0) return 1;
  const index = paid / list;
  if (index <= 1) return 1 + PRICING.fairBonus * (1 - index);
  return Math.max(-1, 1 - PRICING.dearPenalty * (index - 1));
}

// Only valid prices for known items, clamped to today's range (for loading).
export function cleanPrices(def, raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const it of items(def)) {
    const v = raw[it.id];
    if (!Number.isFinite(v)) continue;
    const p = clampPrice(it, v);
    if (p !== listPriceCents(it)) out[it.id] = p;
  }
  return out;
}
