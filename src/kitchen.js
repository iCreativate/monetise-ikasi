// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Kitchen ledger (made-to-order food businesses)
//  Pure maths on plain data, no game state: ingredients bought into the
//  storeroom at an average cost, menu items made from a recipe, and orders
//  paid for when the customer collects them. Money is in cents.
//  The runtime (customers, cooks, the order queue) is in food.js;
//  tools/kitchen-test.mjs runs this module in Node.
// ═══════════════════════════════════════════════════════════════

import { toCents, closeLedgerDay } from './inventory.js';
import { priceCents, acceptChance } from './pricing.js';
import { addBatch, consumeBatches } from './spoilage.js';

const DUPLICATE_WINDOW = 200;

// Same accounts as the shop ledger (inventory.js), plus food thrown away.
// wasteCents is also in cogsCents, so gross profit already pays for it.
export function emptyFoodDay() {
  return {
    revenueCents: 0, cogsCents: 0, purchasesCents: 0, capitalCents: 0, maintenanceCents: 0, wasteCents: 0,
    sales: 0, unitsSold: 0, ordersCooked: 0, failedSales: 0, lostSales: 0,
  };
}

export function createFoodLedger(def, businessId = def.id) {
  const ingredients = {};
  for (const g of def.allIngredients || def.ingredients) ingredients[g.id] = { store: 0, avgCostCents: toCents(g.unitCost), usedTotal: 0, warned: '', batches: [] };
  const menu = {};
  for (const m of def.allMenu || def.menu) menu[m.id] = { soldTotal: 0 };
  return {
    businessId,
    kind: 'food',
    ingredients,
    menu,
    today: emptyFoodDay(),
    yesterday: null,
    lifetime: emptyFoodDay(),
    recentTx: [],
    nextTxId: 1,
    prices: {},
  };
}

function fail(reason) {
  return { ok: false, reason };
}

function ingredientDef(def, id) {
  return def.ingredients.find(g => g.id === id) || null;
}

export function menuItem(def, id) {
  return def.menu.find(m => m.id === id) || null;
}

// ─── Buying ingredients ────────────────────────────────────

export function ingredientSpace(def, ledger, id) {
  const g = ingredientDef(def, id);
  const s = ledger.ingredients[id];
  return g && s ? Math.max(0, g.storeCap - s.store) : 0;
}

export function quoteIngredients(def, ledger, id, qty) {
  const g = ingredientDef(def, id);
  if (!g || !ledger.ingredients[id]) return fail('unknown_ingredient');
  if (!Number.isInteger(qty) || qty <= 0) return fail('invalid_quantity');
  if (qty > ingredientSpace(def, ledger, id)) return fail('storeroom_full');
  const unitCents = toCents(g.unitCost);
  return { ok: true, unitCents, costCents: unitCents * qty };
}

export function buyIngredients(def, ledger, wallet, id, qty) {
  const q = quoteIngredients(def, ledger, id, qty);
  if (!q.ok) return q;
  if (!Number.isInteger(wallet.cents) || wallet.cents < q.costCents) return fail('insufficient_funds');
  receiveIngredients(def, ledger, id, qty, q.costCents);
  wallet.cents -= q.costCents;
  ledger.today.purchasesCents += q.costCents;
  ledger.lifetime.purchasesCents += q.costCents;
  return { ok: true, qty, costCents: q.costCents };
}

// Puts ingredients already paid for into the storeroom (a delivery, or
// the last step of buyIngredients); costCents includes any fee. Books nothing.
export function receiveIngredients(def, ledger, id, qty, costCents) {
  const s = ledger.ingredients[id];
  if (!s || !Number.isInteger(qty) || qty <= 0) return false;
  const unitCents = Math.round(costCents / qty);
  s.avgCostCents = s.store > 0 ? Math.round((s.avgCostCents * s.store + costCents) / (s.store + qty)) : unitCents;
  s.store += qty;
  const g = ingredientDef(def, id);
  if (g?.shelfLifeDays) {
    if (!Array.isArray(s.batches)) s.batches = [];
    addBatch(s.batches, qty, g.shelfLifeDays, unitCents);
  }
  s.warned = '';
  return true;
}

// Largest order that fits both the storeroom and the wallet.
export function affordableIngredientQty(def, ledger, wallet, id, wanted) {
  const g = ingredientDef(def, id);
  if (!g) return 0;
  const unitCents = toCents(g.unitCost);
  if (unitCents <= 0) return 0;
  return Math.max(0, Math.min(wanted, ingredientSpace(def, ledger, id), Math.floor(wallet.cents / unitCents)));
}

// ─── What the kitchen can make ─────────────────────────────

// Ingredient units held back for orders taken but not cooked yet.
// orders: [{ items: [{ id, qty }], state }]
export function reservedUnits(def, orders) {
  const out = {};
  for (const o of orders) {
    if (o.state !== 'queued') continue;
    for (const it of o.items) {
      const m = menuItem(def, it.id);
      for (const [gid, units] of Object.entries(m?.recipe || {})) out[gid] = (out[gid] || 0) + units * it.qty;
    }
  }
  return out;
}

// How many more of a menu item the storeroom can still make.
export function portionsLeft(def, ledger, itemId, reserved = {}) {
  const m = menuItem(def, itemId);
  if (!m) return 0;
  let n = Infinity;
  for (const [gid, units] of Object.entries(m.recipe)) {
    const have = (ledger.ingredients[gid]?.store || 0) - (reserved[gid] || 0);
    n = Math.min(n, Math.floor(Math.max(0, have) / units));
  }
  return n === Infinity ? 0 : n;
}

// True when every item in the order can be made from the free stock.
export function canMakeOrder(def, ledger, items, reserved = {}) {
  const need = {};
  for (const it of items) {
    const m = menuItem(def, it.id);
    if (!m || !Number.isInteger(it.qty) || it.qty <= 0) return false;
    for (const [gid, units] of Object.entries(m.recipe)) need[gid] = (need[gid] || 0) + units * it.qty;
  }
  return Object.entries(need).every(([gid, n]) => (ledger.ingredients[gid]?.store || 0) - (reserved[gid] || 0) >= n);
}

function weightedPick(options, weight, rng) {
  const total = options.reduce((t, o) => t + weight(o), 0);
  let r = rng() * total;
  for (const o of options) {
    r -= weight(o);
    if (r <= 0) return o;
  }
  return options[options.length - 1];
}

// A customer's order: `count` picks weighted by what they like among the
// items on the menu today (`available`), kept while the budget allows and
// the free stock can make them. Above its list price an item is kept only
// if the customer will pay that much (pricing.js); turning it down counts
// as `budget`. reason: ok | out_of_stock (they wanted something the
// storeroom cannot make) | budget | not_on_menu.
export function chooseFoodOrder(def, ledger, { likes, budgetCents, count, available, reserved = {}, rng = Math.random }) {
  // A dish the customer's likes do not name is weighted by its appeal.
  const like = m => likes[m.id] ?? m.appeal ?? 0;
  const options = def.menu.filter(m => available.includes(m.id) && like(m) > 0);
  const wanted = [];
  for (let i = 0; i < count && options.length; i++) wanted.push(weightedPick(options, like, rng).id);
  const items = [];
  const missing = [];
  const held = { ...reserved };
  let totalCents = 0;
  for (const id of wanted) {
    const m = menuItem(def, id);
    const price = priceCents(m, ledger);
    const accept = acceptChance(def, m, ledger);
    if (accept < 1 && rng() >= accept) continue;
    if (totalCents + price > budgetCents) continue;
    if (!canMakeOrder(def, ledger, [{ id, qty: 1 }], held)) {
      if (!missing.includes(id)) missing.push(id);
      continue;
    }
    for (const [gid, units] of Object.entries(m.recipe)) held[gid] = (held[gid] || 0) + units;
    totalCents += price;
    const it = items.find(x => x.id === id);
    if (it) it.qty++; else items.push({ id, qty: 1 });
  }
  let reason = 'ok';
  if (!items.length) reason = missing.length ? 'out_of_stock' : wanted.length ? 'budget' : 'not_on_menu';
  return { items, wanted, missing, totalCents, reason };
}

// At the business's own prices when a ledger is given.
export function orderTotalCents(def, items, ledger = null) {
  return items.reduce((sum, it) => sum + priceCents(menuItem(def, it.id), ledger) * it.qty, 0);
}

// ─── Cooking and selling ───────────────────────────────────

// Takes the ingredients for an order out of the storeroom; the order now
// carries their cost. All or nothing.
export function startCooking(def, ledger, order) {
  if (order.state !== 'queued') return fail('not_queued');
  if (!canMakeOrder(def, ledger, order.items)) return fail('out_of_stock');
  let cogsCents = 0;
  for (const it of order.items) {
    const m = menuItem(def, it.id);
    for (const [gid, units] of Object.entries(m.recipe)) {
      const s = ledger.ingredients[gid];
      const n = units * it.qty;
      s.store -= n;
      s.usedTotal += n;
      if (Array.isArray(s.batches) && s.batches.length > 0) consumeBatches(s.batches, n, s.avgCostCents);
      cogsCents += s.avgCostCents * n;
    }
  }
  order.cogsCents = cogsCents;
  order.state = 'cooking';
  ledger.today.ordersCooked++;
  ledger.lifetime.ordersCooked++;
  return { ok: true, cogsCents };
}

export function newTxId(ledger) {
  return `${ledger.businessId}-${ledger.nextTxId++}`;
}

// The customer collects a cooked order and pays for it. A transaction id
// is paid once; an order that is not ready cannot be sold.
export function sellOrder(def, ledger, wallet, txId, order) {
  if (!txId || ledger.recentTx.includes(txId)) return fail('duplicate_transaction');
  if (order.state !== 'ready') {
    ledger.today.failedSales++;
    ledger.lifetime.failedSales++;
    return fail('not_ready');
  }
  if (!Number.isInteger(wallet.cents)) return fail('invalid_price');
  // The price agreed when the order was taken, even if it changed since.
  const revenueCents = Number.isInteger(order.totalCents) ? order.totalCents : orderTotalCents(def, order.items, ledger);
  const units = order.items.reduce((n, it) => n + it.qty, 0);
  wallet.cents += revenueCents;
  for (const acc of [ledger.today, ledger.lifetime]) {
    acc.revenueCents += revenueCents;
    acc.cogsCents += order.cogsCents;
    acc.sales++;
    acc.unitsSold += units;
  }
  for (const it of order.items) ledger.menu[it.id].soldTotal += it.qty;
  ledger.recentTx.push(txId);
  if (ledger.recentTx.length > DUPLICATE_WINDOW) ledger.recentTx.splice(0, ledger.recentTx.length - DUPLICATE_WINDOW);
  order.state = 'collected';
  return { ok: true, revenueCents, cogsCents: order.cogsCents, units };
}

// Food cooked for a customer who left: its ingredients are lost.
export function wasteOrder(ledger, order) {
  if (order.state !== 'cooking' && order.state !== 'ready') return 0;
  for (const acc of [ledger.today, ledger.lifetime]) {
    acc.wasteCents += order.cogsCents;
    acc.cogsCents += order.cogsCents;
  }
  order.state = 'wasted';
  return order.cogsCents;
}

export function recordLostSale(ledger) {
  ledger.today.lostSales++;
  ledger.lifetime.lostSales++;
}

// costs and opts as for the shop ledger (inventory.js closeDay).
export function closeFoodDay(ledger, costs, opts) {
  return closeLedgerDay(ledger, costs, opts, emptyFoodDay);
}

// ─── Stock figures ─────────────────────────────────────────

export function ingredientValueCents(def, ledger) {
  let total = 0;
  for (const g of def.ingredients) {
    const s = ledger.ingredients[g.id];
    if (s) total += s.store * s.avgCostCents;
  }
  return total;
}

// out | low | ok
export function ingredientStatus(def, ledger, id) {
  const g = ingredientDef(def, id);
  const s = ledger.ingredients[id];
  if (!g || !s) return 'unknown';
  if (s.store === 0) return 'out';
  if (s.store <= Math.ceil(g.storeCap * def.lowStockFraction)) return 'low';
  return 'ok';
}

export function lowIngredients(def, ledger) {
  return def.ingredients.filter(g => ingredientStatus(def, ledger, g.id) !== 'ok').map(g => g.id);
}
