// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Estimates for the decision screens (runtime)
// ═══════════════════════════════════════════════════════════════
// Feeds the player's own figures into forecast.js: average sales since a
// business opened, today's running costs and cash. The UI shows every
// result as an estimate.

import { G } from './game.js';
import { ECONOMY } from './config.js';
import { getCatalogEntry, getRole } from './business-registry.js';
import { getBusinessRecord, ledgerFor, staffOf, resolveBusinessDef } from './empire.js';
import { calculateDailyCosts } from './economy.js';
import { toCents } from './inventory.js';
import { averagePerDay, stockOutlook, orderOutlook, hireOutlook, coverDays, wearOutlook } from './forecast.js';
import { equipmentDef, conditionOf } from './equipment.js';
import { wearOf } from './maintenance.js';
import { MAINTENANCE, FORECAST } from './business-config.js';

function todayDone() {
  return Math.min(1, Math.max(0, (G.dayTicks || 0) / ECONOMY.day_ticks));
}

// Days since the business opened, counting today's part day.
export function daysTraded(id) {
  const opened = getBusinessRecord(id)?.openedDay;
  if (opened == null) return 0;
  return Math.max(0, G.day - opened) + todayDone();
}

function itemState(id, itemId) {
  const L = ledgerFor(id);
  if (!L) return null;
  return L.kind === 'food' ? L.ingredients?.[itemId] : L.products?.[itemId];
}

function itemDef(id, itemId) {
  const def = resolveBusinessDef(getCatalogEntry(id)?.playableDef);
  const L = ledgerFor(id);
  if (!def || !L) return null;
  const list = L.kind === 'food' ? (def.allIngredients || def.ingredients) : (def.allProducts || def.products);
  return list?.find(x => x.id === itemId) || null;
}

// Average units a day over the open time the item had stock (inStock),
// so days it was sold out do not drag the average down; until there is
// enough of that, over every day since opening.
export function itemRatePerDay(st, used, days) {
  const s = st?.inStock;
  const stockedDays = s ? s.ticks / ECONOMY.day_ticks : 0;
  if (stockedDays >= FORECAST.minStockedDays) return averagePerDay(Math.max(0, used - s.from), stockedDays);
  return averagePerDay(used, days);
}

// Days a product or ingredient lasts at its average sales (or use), and
// what may spoil first; with `qty`, after ordering that many more.
// null rate: nothing sold yet to estimate from.
export function stockEstimate(id, itemId, qty = 0) {
  const st = itemState(id, itemId);
  const d = itemDef(id, itemId);
  if (!st || !d) return null;
  const used = (ledgerFor(id).kind === 'food' ? st.usedTotal : st.soldTotal) || 0;
  const ratePerDay = itemRatePerDay(st, used, daysTraded(id));
  const units = (st.shelf || 0) + (st.store || 0);
  const args = { units, ratePerDay, batches: st.batches || [], todayLeft: 1 - todayDone() };
  const out = qty > 0 ? orderOutlook({ ...args, qty, shelfLifeDays: d.shelfLifeDays || 0 }) : stockOutlook(args);
  return { ...out, ratePerDay, units: units + qty, perishable: !!d.shelfLifeDays };
}

// Before hiring into `roleKey` at business `id`.
export function hireEstimate(id, roleKey) {
  const entry = getCatalogEntry(id);
  const role = getRole(entry, roleKey);
  const wageCents = toCents(role?.wagePerDay || 0);
  const staff = staffOf(id);
  const out = hireOutlook({
    wageCents,
    payrollCents: staff.reduce((s, a) => s + toCents(a.salary || 0), 0),
    dailyCostCents: toCents(calculateDailyCosts()),
    cashCents: toCents(G.money),
  });
  return { ...out, wageCents, title: role?.title || roleKey, does: role?.does || '', inRole: staff.filter(a => a.roleKey === roleKey).length };
}

// Before paying `costRands` that adds `upkeepPerDay` rands of running cost.
export function purchaseEstimate(costRands, upkeepPerDay = 0) {
  const afterCents = toCents(G.money - costRands);
  const daily = toCents(calculateDailyCosts());
  const dailyAfter = daily + toCents(upkeepPerDay);
  return { afterCents, dailyCents: daily, dailyAfterCents: dailyAfter, coverAfter: coverDays(afterCents, dailyAfter) };
}

// When an item of equipment is likely to slow work and break, in trading
// days at the business's average sales.
export function wearEstimate(id, equipmentId) {
  const salesPerDay = averagePerDay(ledgerFor(id)?.lifetime?.sales || 0, daysTraded(id));
  const out = wearOutlook(conditionOf(id, equipmentId), wearOf(equipmentDef(id, equipmentId)), salesPerDay, MAINTENANCE.wornBelow);
  return out && { ...out, salesPerDay };
}
