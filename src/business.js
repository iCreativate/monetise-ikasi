// ═══════════════════════════════════════════════════════════════
// Business layer — connects the inventory ledger to the game
// ═══════════════════════════════════════════════════════════════
// Owns G.business (plain data). The ledger maths lives in
// inventory.js; this module handles start conditions, customers,
// staff restocking, warnings and the end-of-day close.

import { G } from './game.js';
import { ECONOMY, CURRENCY_SYMBOL } from './config.js';
import { calculateDailyCosts } from './economy.js';
import { SPAZA_BUSINESS, BUSINESSES } from './business-config.js';
import {
  toCents, fromCents, createLedger, purchaseStock, affordableQty, restockAll,
  restockShelf, neediestShelf, newTxId, sellBasket, recordLostSale, closeDay,
  inventoryValueCents, stockStatus, lowStockProducts, quotePurchase,
} from './inventory.js';
import { Agent } from './agent.js';
import { toScreen } from './engine.js';
import { showToast } from './ui/toast.js';
import { formatMoney } from './format.js';
import { createParticle } from './simulation.js';

export { SPAZA_BUSINESS };

export function isBusinessActive() {
  return !!G.business;
}

export function getBusinessDef() {
  return G.business ? BUSINESSES[G.business.businessId] : null;
}

function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function formatCents(cents) {
  return formatMoney(fromCents(cents), { cents: true });
}

// G.money stays in rands for the rest of the game; ledger calls work on
// a cents wallet and write back only when the call succeeded.
function withWallet(fn) {
  const wallet = { cents: toCents(G.money) };
  const result = fn(wallet);
  if (result.ok) {
    G.money = fromCents(wallet.cents);
    G.uiDirty = true;
  }
  return result;
}

// ─── Start ─────────────────────────────────────────────────

export function startBusiness(def, spawn) {
  G.money = def.startCash;
  G.business = createLedger(def);
  const ledger = G.business;

  let budgetLeft = toCents(def.openingStockBudget);
  let spent = 0;
  for (const p of def.products) {
    const q = quotePurchase(def, ledger, p.id, p.openingQty);
    if (!q.ok || q.costCents > budgetLeft) continue;
    const r = withWallet(w => purchaseStock(def, ledger, w, p.id, p.openingQty));
    if (r.ok) { budgetLeft -= r.costCents; spent += r.costCents; }
  }
  // Opening stock is part of setting up, not a trading-day purchase.
  ledger.today.purchasesCents = 0;
  ledger.openingStockCents = spent;
  restockAll(def, ledger);

  const a = def.assistant;
  const assistant = new Agent(a.roleKey, spawn.x, spawn.y, { name: a.name, salary: a.dailyWage });
  assistant.characterId = a.characterId;
  assistant.stationRoom = a.stationRoom;
  G.agents.push(assistant);
  assistant.returnToStation();

  showToast(fill(def.strings.openingStock, {
    amount: formatCents(spent),
    budget: formatMoney(def.openingStockBudget, { cents: true }),
  }));
}

// ─── Player actions ────────────────────────────────────────

export function orderProduct(productId, qty) {
  const def = getBusinessDef();
  if (!def) return { ok: false, reason: 'unknown_product' };
  const r = withWallet(w => purchaseStock(def, G.business, w, productId, qty));
  const p = def.products.find(x => x.id === productId);
  if (r.ok) {
    showToast(fill(def.strings.orderOk, { qty, name: p.name, amount: formatCents(r.costCents) }));
  } else {
    showToast(`❌ ${def.strings.reasons[r.reason] || r.reason}`);
  }
  return r;
}

// Default order size: the reorder quantity, trimmed to storeroom space and cash.
export function suggestedOrder(productId) {
  const def = getBusinessDef();
  const p = def?.products.find(x => x.id === productId);
  if (!p) return 0;
  return affordableQty(def, G.business, { cents: toCents(G.money) }, productId, p.reorderQty);
}

export function restockShelvesNow() {
  const def = getBusinessDef();
  if (!def) return 0;
  const units = restockAll(def, G.business);
  showToast(units > 0 ? fill(def.strings.restocked, { units }) : def.strings.nothingToRestock);
  G.uiDirty = true;
  return units;
}

// ─── Customers ─────────────────────────────────────────────

export function roomVisitorCapacity(room) {
  const def = getBusinessDef();
  if (!def || room.typeKey !== def.customers.counterRoom) return 1;
  return Math.max(1, Math.min(def.customers.counterCapacity, room.customerPositions?.length || 1));
}

// Arrivals per tick; service speed at the counter caps actual sales.
export function customerArrivalChance() {
  const def = getBusinessDef();
  const c = def.customers;
  const repFactor = Math.max(0.2, G.reputation / c.reputationRef);
  return (c.perDay / ECONOMY.day_ticks) * repFactor;
}

function describeItems(def, items) {
  const names = items.map(it => {
    const p = def.products.find(x => x.id === it.id);
    return it.qty > 1 ? `${it.qty} × ${p.name.toLowerCase()}` : p.name.toLowerCase();
  });
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
}

// What the customer wants is drawn from demand alone; the basket is the
// part of that wish list the shelves can supply right now.
function chooseWants(def) {
  const c = def.customers;
  const count = c.minItems + Math.floor(Math.random() * (c.maxItems - c.minItems + 1));
  const pool = def.products.slice();
  const wants = [];
  while (wants.length < count && pool.length > 0) {
    const total = pool.reduce((s, p) => s + p.demand, 0);
    let r = Math.random() * total;
    let i = 0;
    for (; i < pool.length - 1; i++) { r -= pool[i].demand; if (r <= 0) break; }
    const p = pool.splice(i, 1)[0];
    wants.push({ id: p.id, qty: 1 + Math.floor(Math.random() * p.maxPerBasket) });
  }
  return wants;
}

export function customerDialogue(v) {
  const def = getBusinessDef();
  if (!def) return null;
  const s = def.strings;
  const pause = def.customers.linePauses;
  const wants = chooseWants(def);
  const basket = [];
  for (const w of wants) {
    const shelf = G.business.products[w.id].shelf;
    if (shelf > 0) basket.push({ id: w.id, qty: Math.min(w.qty, shelf) });
  }
  v.wants = wants;
  v.basket = basket;
  v.paid = false;

  if (basket.length === 0) {
    v.satisfaction = Math.min(v.satisfaction, 0.3);
    return [
      ['visitor', fill(pick(s.customerNothing), { items: describeItems(def, wants) }), pause[0]],
      ['agent', pick(s.assistantSoldOut), pause[1]],
      ['visitor', pick(s.customerLeavesEmpty), pause[2]],
    ];
  }
  const total = basket.reduce((sum, it) => {
    const p = def.products.find(x => x.id === it.id);
    return sum + toCents(p.price) * it.qty;
  }, 0);
  return [
    ['visitor', fill(pick(s.customerAsk), { items: describeItems(def, basket) }), pause[0]],
    ['agent', fill(pick(s.assistantTotal), { total: formatCents(total) }), pause[1]],
    ['visitor', pick(s.customerPays), pause[2]],
  ];
}

// Called once when the counter conversation finishes.
export function checkoutCustomer(v) {
  const def = getBusinessDef();
  if (!def || v.paid || !v.basket || v.basket.length === 0) return null;
  if (!v.txId) v.txId = newTxId(G.business);
  const r = withWallet(w => sellBasket(def, G.business, w, v.txId, v.basket));
  if (!r.ok) {
    v.satisfaction = Math.min(v.satisfaction, 0.3);
    return r;
  }
  v.paid = true;
  v.satisfaction = Math.max(v.satisfaction, 0.7);
  const rands = fromCents(r.revenueCents);
  G.totalRevenue += rands;
  G.dayRevenueAcc += rands;
  G.visitorStats.dailyPurchases++;
  G.visitorStats.dailyPurchaseRevenue += rands;
  const missed = v.wants.length > v.basket.length;
  G.reputation = Math.min(100, G.reputation + (missed ? 0 : def.customers.saleReputation));

  const sc = toScreen(v.x, v.y);
  for (let i = 0; i < 4; i++) {
    const p = createParticle(sc.x, sc.y, 'money');
    p.text = i === 0 ? `+${formatCents(r.revenueCents)}` : `+${CURRENCY_SYMBOL}`;
    G.particles.push(p);
  }
  return r;
}

// Visitor has left the building.
export function finishCustomerVisit(v) {
  const def = getBusinessDef();
  if (!def || v.paid) return;
  recordLostSale(G.business);
  if (v.basket && v.basket.length === 0) {
    G.reputation = Math.max(0, G.reputation - def.customers.lostSaleReputation);
  }
}

export function customerLeaveSpeech(v, happy) {
  if (!getBusinessDef()) return null;
  if (v.paid) return pick(['Sharp! 👍', 'Ngiyabonga! 😊', 'See you tomorrow!']);
  return happy ? null : pick(['Eish, too slow. 😤', 'I\'ll go next door.', 'Hayi... 😒']);
}

// ─── Per-tick upkeep ───────────────────────────────────────

let restockTimer = 0;

export function tickBusiness(dt) {
  const def = getBusinessDef();
  if (!def) return;

  restockTimer += dt;
  if (restockTimer >= def.restock.intervalTicks) {
    restockTimer = 0;
    // Restocking is abstracted as small top-ups between customers, so a busy
    // counter still gets its shelves filled.
    const onShift = G.agents.some(a =>
      a.roleKey === def.assistant.roleKey && !a.inMeeting && a.state !== 'break' && a.energy > 0.1);
    const id = onShift ? neediestShelf(def, G.business) : null;
    if (id && restockShelf(def, G.business, id, def.restock.unitsPerAction) > 0) G.uiDirty = true;
  }

  for (const p of def.products) {
    const st = stockStatus(def, G.business, p.id);
    const s = G.business.products[p.id];
    const level = st === 'out' ? 'out' : st === 'low' ? 'low' : '';
    if (level && s.warned !== level) {
      s.warned = level;
      showToast(fill(level === 'out' ? def.strings.outOfStock : def.strings.lowStock, { name: p.name }));
    }
  }
}

// Returns the day's COGS in rands so the day cycle can report net profit.
export function closeBusinessDay(expensesRands) {
  if (!G.business) return 0;
  const day = closeDay(G.business, toCents(expensesRands));
  return fromCents(day.cogsCents);
}

// ─── Dashboard data ────────────────────────────────────────

export function getDashboard() {
  const def = getBusinessDef();
  if (!def) return null;
  const t = G.business.today;
  const grossCents = t.revenueCents - t.cogsCents;
  // Wages and rent are charged in one amount when the day closes.
  const expensesCents = toCents(calculateDailyCosts());
  return {
    def,
    cashCents: toCents(G.money),
    inventoryCents: inventoryValueCents(def, G.business),
    today: { ...t, grossCents, expensesCents, netCents: grossCents - expensesCents },
    yesterday: G.business.yesterday,
    lowStock: lowStockProducts(def, G.business),
    products: def.products.map(p => ({
      def: p,
      state: G.business.products[p.id],
      status: stockStatus(def, G.business, p.id),
      suggested: suggestedOrder(p.id),
    })),
  };
}
