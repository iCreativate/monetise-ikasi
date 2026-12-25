// ═══════════════════════════════════════════════════════════════
// Inventory ledger — stock, purchases, sales and daily accounts
// ═══════════════════════════════════════════════════════════════
// Business-agnostic: any shop-style business passes its own catalogue.
// Pure module (no G, no DOM) so it can be tested in Node.
//
// All money is integer cents. Cash lives outside the ledger and is
// passed in as a wallet `{ cents }`; every operation validates fully
// before mutating anything, so a failed call changes neither the
// wallet nor the stock.

import { priceCents as priceOf } from './pricing.js';
import { addBatch, consumeBatches } from './spoilage.js';

const DUPLICATE_WINDOW = 200;

export function toCents(rands) {
  return Math.round(Number(rands) * 100);
}

export function fromCents(cents) {
  return cents / 100;
}

// capitalCents: premises, equipment and upgrades paid for that day. It is
// investment, not an operating cost, so it never reaches net profit.
// maintenanceCents: equipment services paid that day (equipment.js), an
// operating cost booked with the day's other cost lines at close.
function emptyDay() {
  return {
    revenueCents: 0,
    cogsCents: 0,
    purchasesCents: 0,
    capitalCents: 0,
    maintenanceCents: 0,
    wasteCents: 0,
    sales: 0,
    unitsSold: 0,
    failedSales: 0,
    lostSales: 0,
  };
}

// Operating costs. Every ledger (shop or kitchen) books the same lines. The
// first four are charged once at day close (CHARGED_LINES); maintenance is
// paid when a service is bought and joins them in the day's books.
export const CHARGED_LINES = ['wagesCents', 'rentCents', 'utilitiesCents', 'upkeepCents'];
export const COST_LINES = [...CHARGED_LINES, 'maintenanceCents'];

export function emptyCosts() {
  const out = {};
  for (const k of COST_LINES) out[k] = 0;
  return out;
}

export function costTotalCents(costs) {
  let total = 0;
  for (const k of COST_LINES) total += costs?.[k] || 0;
  return total;
}

// A bare amount (older callers and tests) is booked as upkeep.
function toCostLines(costs) {
  if (typeof costs === 'number') return { ...emptyCosts(), upkeepCents: Math.max(0, Math.round(costs)) };
  const out = emptyCosts();
  for (const k of COST_LINES) out[k] = Math.max(0, Math.round(costs?.[k] || 0));
  return out;
}

export function recordCapital(ledger, cents) {
  const c = Math.max(0, Math.round(cents));
  ledger.today.capitalCents = (ledger.today.capitalCents || 0) + c;
  ledger.lifetime.capitalCents = (ledger.lifetime.capitalCents || 0) + c;
}

// One closed day as kept in ledger.history (newest last).
function historyRow(day, closed) {
  return {
    day,
    revenueCents: closed.revenueCents,
    cogsCents: closed.cogsCents,
    grossCents: closed.grossCents,
    ...closed.costs,
    expensesCents: closed.expensesCents,
    netCents: closed.netCents,
    purchasesCents: closed.purchasesCents,
    capitalCents: closed.capitalCents || 0,
    wasteCents: closed.wasteCents || 0,
    sales: closed.sales,
    lostSales: closed.lostSales,
  };
}

// Closes any ledger's day: books its operating costs line by line, adds
// them to the lifetime totals (ledger.stats), keeps the last `keep` days in
// ledger.history and starts a fresh day from `fresh()`.
// opts: { day, keep }
export function closeLedgerDay(ledger, costs, opts, fresh) {
  const t = ledger.today;
  const lines = toCostLines(costs);
  lines.maintenanceCents += t.maintenanceCents || 0;
  const expensesCents = costTotalCents(lines);
  const grossCents = t.revenueCents - t.cogsCents;
  ledger.yesterday = { ...t, costs: lines, expensesCents, grossCents, netCents: grossCents - expensesCents };
  if (ledger.stats) {
    ledger.stats.expensesCents = (ledger.stats.expensesCents || 0) + expensesCents;
    const life = ledger.stats.costs || (ledger.stats.costs = emptyCosts());
    for (const k of COST_LINES) life[k] = (life[k] || 0) + lines[k];
  }
  const keep = opts?.keep || 0;
  if (keep > 0) {
    if (!Array.isArray(ledger.history)) ledger.history = [];
    ledger.history.push(historyRow(opts.day ?? null, ledger.yesterday));
    if (ledger.history.length > keep) ledger.history.splice(0, ledger.history.length - keep);
  }
  ledger.today = fresh();
  return ledger.yesterday;
}

// Per-product lifetime books: units received, takings and cost of the
// units sold, and expired units and their cost. Detail only: the ledger's
// day and lifetime totals stay the books of record.
export const PRODUCT_BOOK_FIELDS = ['boughtUnits', 'revenueCents', 'cogsCents', 'wasteUnits', 'wasteCents'];

export function emptyProductBooks() {
  const out = {};
  for (const k of PRODUCT_BOOK_FIELDS) out[k] = 0;
  return out;
}

export function createLedger(def) {
  const products = {};
  for (const p of def.allProducts || def.products) {
    products[p.id] = { shelf: 0, store: 0, avgCostCents: toCents(p.wholesale), soldTotal: 0, warned: '', batches: [], ...emptyProductBooks() };
  }
  return {
    businessId: def.id,
    products,
    today: emptyDay(),
    yesterday: null,
    lifetime: emptyDay(),
    recentTx: [],
    nextTxId: 1,
    prices: {},
    autoRestock: false,
  };
}

function productDef(def, id) {
  return def.products.find(p => p.id === id) || null;
}

function isWholeQty(qty) {
  return Number.isInteger(qty) && qty > 0;
}

function fail(reason) {
  return { ok: false, reason };
}

export function storeroomSpace(def, ledger, id) {
  const p = productDef(def, id);
  const s = ledger.products[id];
  if (!p || !s) return 0;
  return Math.max(0, p.storeCap - s.store);
}

export function quotePurchase(def, ledger, id, qty) {
  const p = productDef(def, id);
  if (!p || !ledger.products[id]) return fail('unknown_product');
  if (!isWholeQty(qty)) return fail('invalid_quantity');
  const unitCents = toCents(p.wholesale);
  if (!Number.isFinite(unitCents) || unitCents <= 0) return fail('invalid_price');
  if (qty > storeroomSpace(def, ledger, id)) return fail('storeroom_full');
  return { ok: true, costCents: unitCents * qty, unitCents };
}

// Ordered stock goes to the storeroom; cost is averaged into the unit cost
// so COGS stays correct if wholesale prices change later.
export function purchaseStock(def, ledger, wallet, id, qty) {
  const q = quotePurchase(def, ledger, id, qty);
  if (!q.ok) return q;
  if (!Number.isInteger(wallet.cents) || wallet.cents < q.costCents) return fail('insufficient_funds');

  receiveStock(def, ledger, id, qty, q.costCents);
  wallet.cents -= q.costCents;
  ledger.today.purchasesCents += q.costCents;
  ledger.lifetime.purchasesCents += q.costCents;
  return { ok: true, qty, costCents: q.costCents };
}

// Puts stock already paid for into the storeroom (a delivery, or the last
// step of purchaseStock). costCents is what the units cost in total,
// fees included; it is averaged into the unit cost. Books nothing.
export function receiveStock(def, ledger, id, qty, costCents) {
  const s = ledger.products[id];
  if (!s || !isWholeQty(qty)) return false;
  const held = s.shelf + s.store;
  const unitCents = Math.round(costCents / qty);
  s.avgCostCents = held > 0 ? Math.round((s.avgCostCents * held + costCents) / (held + qty)) : unitCents;
  s.store += qty;
  s.boughtUnits = (s.boughtUnits || 0) + qty;
  const p = productDef(def, id);
  if (p?.shelfLifeDays) {
    if (!Array.isArray(s.batches)) s.batches = [];
    addBatch(s.batches, qty, p.shelfLifeDays, unitCents);
  }
  s.warned = '';
  return true;
}

// Largest order that fits both the storeroom and the wallet (0 if none).
export function affordableQty(def, ledger, wallet, id, wanted) {
  const p = productDef(def, id);
  if (!p) return 0;
  const unitCents = toCents(p.wholesale);
  if (unitCents <= 0) return 0;
  return Math.max(0, Math.min(wanted, storeroomSpace(def, ledger, id), Math.floor(wallet.cents / unitCents)));
}

export function restockShelf(def, ledger, id, maxUnits = Infinity) {
  const p = productDef(def, id);
  const s = ledger.products[id];
  if (!p || !s) return 0;
  const units = Math.max(0, Math.min(p.shelfCap - s.shelf, s.store, maxUnits));
  s.shelf += units;
  s.store -= units;
  return units;
}

export function restockAll(def, ledger) {
  let units = 0;
  for (const p of def.products) units += restockShelf(def, ledger, p.id);
  return units;
}

// Shelf slot that most needs filling (lowest fill ratio with storeroom stock).
export function neediestShelf(def, ledger) {
  let best = null, bestRatio = 1;
  for (const p of def.products) {
    const s = ledger.products[p.id];
    if (s.store <= 0 || s.shelf >= p.shelfCap) continue;
    const ratio = s.shelf / p.shelfCap;
    if (ratio < bestRatio) { bestRatio = ratio; best = p.id; }
  }
  return best;
}

export function newTxId(ledger) {
  return `${ledger.businessId}-${ledger.nextTxId++}`;
}

// All-or-nothing sale. `items` is [{ id, qty }]; quantities for the same
// product are combined before checking shelf stock.
export function sellBasket(def, ledger, wallet, txId, items) {
  const reject = (reason) => {
    ledger.today.failedSales++;
    ledger.lifetime.failedSales++;
    return fail(reason);
  };
  if (!txId || ledger.recentTx.includes(txId)) return fail('duplicate_transaction');
  if (!Array.isArray(items) || items.length === 0) return reject('empty_basket');
  if (!Number.isInteger(wallet.cents)) return reject('invalid_price');

  const wanted = new Map();
  for (const it of items) {
    if (!it || !productDef(def, it.id) || !ledger.products[it.id]) return reject('unknown_product');
    if (!isWholeQty(it.qty)) return reject('invalid_quantity');
    wanted.set(it.id, (wanted.get(it.id) || 0) + it.qty);
  }

  let revenueCents = 0, cogsCents = 0, units = 0;
  const lines = [];
  for (const [id, qty] of wanted) {
    const p = productDef(def, id);
    const s = ledger.products[id];
    const priceCents = priceOf(p, ledger);
    if (!Number.isFinite(priceCents) || priceCents <= 0) return reject('invalid_price');
    if (s.shelf < qty) return reject('out_of_stock');
    revenueCents += priceCents * qty;
    cogsCents += s.avgCostCents * qty;
    units += qty;
    lines.push({ id, qty, priceCents, costCents: s.avgCostCents * qty });
  }

  for (const { id, qty, priceCents, costCents } of lines) {
    const s = ledger.products[id];
    s.shelf -= qty;
    s.soldTotal += qty;
    s.revenueCents = (s.revenueCents || 0) + priceCents * qty;
    s.cogsCents = (s.cogsCents || 0) + costCents;
    if (Array.isArray(s.batches) && s.batches.length > 0) consumeBatches(s.batches, qty, s.avgCostCents);
  }
  wallet.cents += revenueCents;
  ledger.recentTx.push(txId);
  if (ledger.recentTx.length > DUPLICATE_WINDOW) ledger.recentTx.shift();

  for (const day of [ledger.today, ledger.lifetime]) {
    day.revenueCents += revenueCents;
    day.cogsCents += cogsCents;
    day.sales++;
    day.unitsSold += units;
  }
  return { ok: true, txId, revenueCents, cogsCents, units, lines };
}

// Today's lost sales by why the customer left (today.lostBy), for the day
// report. Shared by shop and kitchen ledgers.
export function countLostReason(ledger, reason) {
  if (!ledger?.today || !reason) return;
  const by = ledger.today.lostBy || (ledger.today.lostBy = {});
  by[reason] = (by[reason] || 0) + 1;
}

// Open time an item had stock (item.inStock { ticks, from }), so its
// average sales leave out time it was sold out. `used` is its soldTotal
// (shop) or usedTotal (kitchen); `from` is that count when counting began.
export function countInStock(item, used, dt) {
  if (!item || !(dt > 0)) return;
  if (!item.inStock) item.inStock = { ticks: 0, from: used || 0 };
  item.inStock.ticks += dt;
}

// Staff time while open, by role (today.work { roleKey: { staffTicks,
// busyTicks } }): `busy` is the share of this tick the person was working,
// 0 to 1.
export function countWork(ledger, roleKey, dt, busy) {
  if (!ledger?.today || !roleKey || !(dt > 0)) return;
  const work = ledger.today.work || (ledger.today.work = {});
  const w = work[roleKey] || (work[roleKey] = { staffTicks: 0, busyTicks: 0 });
  w.staffTicks += dt;
  w.busyTicks += dt * Math.max(0, Math.min(1, busy || 0));
}

export function recordLostSale(ledger) {
  ledger.today.lostSales++;
  ledger.lifetime.lostSales++;
}

// Closes the trading day; `costs` are the day's operating costs by line
// (COST_LINES) or one amount in cents. Stock purchases are not expenses:
// they become inventory and reach profit through COGS when sold.
export function closeDay(ledger, costs, opts) {
  return closeLedgerDay(ledger, costs, opts, emptyDay);
}

export function inventoryValueCents(def, ledger) {
  let total = 0;
  for (const p of def.products) {
    const s = ledger.products[p.id];
    total += (s.shelf + s.store) * s.avgCostCents;
  }
  return total;
}

export function stockStatus(def, ledger, id) {
  const p = productDef(def, id);
  const s = ledger.products[id];
  if (!p || !s) return 'unknown';
  const held = s.shelf + s.store;
  if (held === 0) return 'out';
  if (s.shelf === 0) return 'shelf_empty';
  if (held <= Math.ceil(p.shelfCap * def.lowStockFraction)) return 'low';
  return 'ok';
}

export function lowStockProducts(def, ledger) {
  return def.products.filter(p => {
    const st = stockStatus(def, ledger, p.id);
    return st === 'low' || st === 'out' || st === 'shelf_empty';
  });
}

// Margin on the selling price: the business's own price when a ledger is given.
export function marginPercent(p, ledger = null) {
  const price = priceOf(p, ledger);
  return price > 0 ? ((price - toCents(p.wholesale)) / price) * 100 : 0;
}
