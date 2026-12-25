// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Service business ledger (pure maths, Step C)
// ═══════════════════════════════════════════════════════════════
// For service businesses (barber shop, car wash, hair salon). Same
// accounting contract as inventory.js (retail) and kitchen.js (food):
// money in cents, consumables bought into store at average cost,
// services priced via pricing.js, and days closed via closeLedgerDay
// so finance.js, history, maintenance and payroll plug in directly
// once art arrives and these businesses become playable.

import { toCents, emptyCosts, closeLedgerDay } from './inventory.js';
import { priceCents as priceOf } from './pricing.js';

const DUPLICATE_WINDOW = 200;
const WORKDAY_MINUTES = 480; // 8-hour trading day

export function emptyServiceDay() {
  return {
    revenueCents: 0,
    cogsCents: 0,
    purchasesCents: 0,
    capitalCents: 0,
    maintenanceCents: 0,
    sales: 0,
    minutesWorked: 0,
    failedSales: 0,
    lostSales: 0,
  };
}

export function createServiceLedger(entry) {
  const consumables = {};
  for (const c of entry.consumables || []) {
    consumables[c.id] = { store: 0, avgCostCents: toCents(c.unitCost), usedTotal: 0 };
  }
  const services = {};
  for (const s of entry.services || []) {
    services[s.id] = { soldTotal: 0 };
  }
  return {
    businessId: entry.id,
    kind: 'service',
    consumables,
    services,
    today: emptyServiceDay(),
    yesterday: null,
    lifetime: emptyServiceDay(),
    history: [],
    prices: {},
    recentTx: [],
    nextTxId: 1,
    stats: { daysClosed: 0, profitableDays: 0, expensesCents: 0, costs: emptyCosts() },
  };
}

function fail(reason) {
  return { ok: false, reason };
}

function consumableDef(entry, id) {
  return (entry.consumables || []).find(c => c.id === id) || null;
}

export function serviceDef(entry, id) {
  return (entry.services || []).find(s => s.id === id) || null;
}

export function consumableSpace(entry, ledger, id) {
  const c = consumableDef(entry, id);
  const s = ledger.consumables[id];
  return c && s ? Math.max(0, c.storeCap - s.store) : 0;
}

export function buyConsumables(entry, ledger, wallet, id, qty) {
  const c = consumableDef(entry, id);
  const s = ledger.consumables[id];
  if (!c || !s) return fail('unknown_consumable');
  if (!Number.isInteger(qty) || qty <= 0) return fail('invalid_qty');
  if (qty > consumableSpace(entry, ledger, id)) return fail('store_full');
  const unitCents = toCents(c.unitCost);
  const costCents = unitCents * qty;
  if (!Number.isInteger(wallet.cents) || wallet.cents < costCents) return fail('insufficient_funds');
  s.avgCostCents = s.store > 0
    ? Math.round((s.avgCostCents * s.store + costCents) / (s.store + qty))
    : unitCents;
  s.store += qty;
  wallet.cents -= costCents;
  ledger.today.purchasesCents += costCents;
  ledger.lifetime.purchasesCents += costCents;
  return { ok: true, qty, costCents };
}

export function consumableValueCents(entry, ledger) {
  let total = 0;
  for (const c of entry.consumables || []) {
    const s = ledger.consumables[c.id];
    if (s) total += s.store * s.avgCostCents;
  }
  return total;
}

export function canPerformService(entry, ledger, serviceId) {
  const svc = serviceDef(entry, serviceId);
  if (!svc) return false;
  for (const [cid, need] of Object.entries(svc.consumables || {})) {
    const s = ledger.consumables[cid];
    if (!s || s.store < need) return false;
  }
  return true;
}

// How many times `serviceId` can be completed in one trading day.
export function serviceCapacityPerDay(entry, activeStaffCount, serviceId, slowMult = 1) {
  const svc = serviceDef(entry, serviceId);
  if (!svc || svc.minutes <= 0 || activeStaffCount <= 0) return 0;
  const effectiveMinutes = svc.minutes * Math.max(1, slowMult);
  return Math.floor((WORKDAY_MINUTES * activeStaffCount) / effectiveMinutes);
}

export function newServiceTxId(ledger) {
  return `${ledger.businessId}-${ledger.nextTxId++}`;
}

export function performService(entry, ledger, wallet, txId, serviceId) {
  if (!txId || ledger.recentTx.includes(txId)) {
    ledger.today.failedSales++;
    ledger.lifetime.failedSales++;
    return fail('duplicate_tx');
  }
  const svc = serviceDef(entry, serviceId);
  if (!svc) return fail('unknown_service');
  if (!canPerformService(entry, ledger, serviceId)) {
    ledger.today.failedSales++;
    ledger.lifetime.failedSales++;
    return fail('out_of_stock');
  }
  const revenueCents = priceOf(svc, ledger);
  let cogsCents = 0;
  for (const [cid, need] of Object.entries(svc.consumables || {})) {
    const s = ledger.consumables[cid];
    s.store -= need;
    s.usedTotal += need;
    cogsCents += s.avgCostCents * need;
  }
  wallet.cents += revenueCents;
  ledger.services[serviceId].soldTotal++;
  ledger.recentTx.push(txId);
  if (ledger.recentTx.length > DUPLICATE_WINDOW) ledger.recentTx.shift();
  for (const acc of [ledger.today, ledger.lifetime]) {
    acc.revenueCents += revenueCents;
    acc.cogsCents += cogsCents;
    acc.sales++;
    acc.minutesWorked += svc.minutes || 0;
  }
  return { ok: true, txId, serviceId, revenueCents, cogsCents, minutes: svc.minutes || 0 };
}

export function closeServiceDay(ledger, costs, opts) {
  const closed = closeLedgerDay(ledger, costs, opts, emptyServiceDay);
  if (ledger.stats) {
    ledger.stats.daysClosed++;
    if (closed.netCents > 0) ledger.stats.profitableDays++;
  }
  return closed;
}
