// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Stock procurement and deliveries
// ═══════════════════════════════════════════════════════════════
// Orders stock from suppliers for delivery. An order is paid when it is
// placed (goods and delivery fee, booked as the business's stock
// purchases) and its stock reaches the storeroom when the delivery
// arrives in one of the day's windows. A business that is closed when
// the delivery comes misses it; the supplier brings it in the next window
// and cancels with a full refund after PROCUREMENT.maxRolls misses.
// Daily Auto-Stock, switched on per business, reorders by each item's
// settings once every game hour, within the business's daily stock budget
// and never into the cash needed for the day's running costs. State:
// G.empire.procurement (saved). docs/PROCUREMENT.md

import { G } from './game.js';
import { ECONOMY } from './config.js';
import { PROCUREMENT } from './procurement-config.js';
import {
  emptyProcurement, hourAt, clockText, tradingTime, windowDef, supplierDef, suppliersFor, deliveryFeeCents,
  scheduleDelivery, rollDelivery, landedCosts, fitSetting, planAutoStock, isPending, pendingUnits,
} from './procurement-rules.js';
import { onTheWayFrom } from './truck-rules.js';
import { townshipDailyCosts } from './finance.js';
import { getBusinessDef } from './business.js';
import { isFoodBusiness, foodDef, foodLedger } from './food.js';
import { toCents, fromCents, receiveStock } from './inventory.js';
import { receiveIngredients } from './kitchen.js';
import { getBusinessRecord, ledgerFor, ownedBusinessIds, isOperational } from './empire.js';
import { getCatalogEntry } from './business-registry.js';
import { GAME_UI } from './ui-config.js';
import { formatMoney } from './format.js';
import { showToast } from './ui/toast.js';
import { requestSave } from './save-events.js';

const S = () => GAME_UI.strings.procurement;
const fill = (t, vars) => t.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
const money = cents => formatMoney(fromCents(cents), { cents: true });
const businessName = id => getCatalogEntry(id)?.name || id;

export function procurementState() {
  if (!G.empire.procurement) G.empire.procurement = emptyProcurement();
  return G.empire.procurement;
}

// ─── Clock ─────────────────────────────────────────────────

export function gameHour() {
  return hourAt(G.dayTicks, ECONOMY.day_ticks);
}

export function gameClockText() {
  return clockText(gameHour());
}

function now() {
  return tradingTime(G.day, gameHour());
}

// Trading time now, in hours (procurement-rules.js tradingTime).
export const tradingNow = now;

// Booked and delivered orders as the trucks see them (truck-rules.js).
export function truckDeliveries() {
  const state = G.empire?.procurement;
  if (!state) return [];
  const out = [];
  for (const o of state.orders) {
    if (!isPending(o)) continue;
    out.push({ id: o.id, businessId: o.businessId, stopT: tradingTime(o.day, o.hour), placedT: placedTime(o) });
  }
  for (const h of state.history) {
    if (h.outcome !== 'delivered') continue;
    out.push({ id: h.id, businessId: h.businessId, stopT: tradingTime(h.day, h.hour), placedT: null });
  }
  return out;
}

function placedTime(order) {
  return order.placedDay != null && order.placedHour != null ? tradingTime(order.placedDay, order.placedHour) : null;
}

// When a delivery is due: "Today 08:30", "Tomorrow 12:00" or "Day 7 16:30".
export function etaText(order) {
  const time = clockText(order.hour);
  if (order.day === G.day) return fill(S().today, { time });
  if (order.day === G.day + 1) return fill(S().tomorrow, { time });
  return fill(S().onDay, { day: order.day, time });
}

// ─── Stock items ───────────────────────────────────────────

// The items a business can have delivered, with what it holds now:
// { id, name, icon, unitCents, held, cap, space, pending, reorderQty, perishable }.
// space is storeroom room not already taken by deliveries on their way.
export function stockItems(businessId) {
  const state = procurementState();
  const out = [];
  if (G.business?.businessId === businessId) {
    const def = getBusinessDef();
    for (const p of def?.products || []) {
      const s = G.business.products[p.id];
      if (!s) continue;
      const pending = pendingUnits(state, businessId, p.id);
      out.push({
        id: p.id, name: p.name, icon: p.icon, unitCents: toCents(p.wholesale), held: s.shelf + s.store,
        cap: p.shelfCap + p.storeCap, space: Math.max(0, p.storeCap - s.store - pending), pending,
        reorderQty: p.reorderQty, perishable: !!p.shelfLifeDays,
      });
    }
  } else if (isFoodBusiness(businessId) && foodLedger(businessId)) {
    const def = foodDef(businessId);
    const L = foodLedger(businessId);
    for (const g of def.ingredients) {
      const s = L.ingredients[g.id];
      if (!s) continue;
      const pending = pendingUnits(state, businessId, g.id);
      out.push({
        id: g.id, name: g.name, icon: null, unitCents: toCents(g.unitCost), held: s.store,
        cap: g.storeCap, space: Math.max(0, g.storeCap - s.store - pending), pending,
        reorderQty: g.reorderQty, perishable: !!g.shelfLifeDays,
      });
    }
  }
  return out;
}

export function itemSetting(businessId, item) {
  return fitSetting(procurementState().settings[businessId]?.[item.id], item, suppliersFor(businessId, item.id));
}

// patch: any of { auto, min, target, max, dayCapCents, supplier, priority }.
export function setItemSetting(businessId, itemId, patch) {
  const item = stockItems(businessId).find(i => i.id === itemId);
  if (!item) return null;
  const state = procurementState();
  const merged = fitSetting({ ...itemSetting(businessId, item), ...patch }, item, suppliersFor(businessId, itemId));
  if (!state.settings[businessId]) state.settings[businessId] = {};
  state.settings[businessId][itemId] = merged;
  G.uiDirty = true;
  requestSave('procurement');
  return merged;
}

export function spendLimitCents(businessId) {
  const v = procurementState().limits[businessId];
  return Number.isFinite(v) ? v : PROCUREMENT.defaultSpendLimitCents;
}

export function setSpendLimit(businessId, cents) {
  if (!Number.isFinite(cents) || cents < 0) return;
  procurementState().limits[businessId] = Math.round(cents);
  G.uiDirty = true;
  requestSave('procurement');
}

// What auto-stock has spent for a business today. Keyed by day, so the
// allowance starts again each morning without touching booked orders.
export function autoSpentTodayCents(businessId) {
  const s = procurementState().spent[businessId];
  return s && s.day === G.day ? s.cents : 0;
}

function spentByItemToday(businessId) {
  const s = procurementState().spent[businessId];
  return s && s.day === G.day ? s.items || {} : {};
}

// lineCosts: [{ itemId, cents }], the order's landed cost per line.
function addAutoSpent(businessId, cents, lineCosts) {
  const state = procurementState();
  const s = state.spent[businessId];
  const items = s && s.day === G.day ? { ...(s.items || {}) } : {};
  for (const l of lineCosts) items[l.itemId] = (items[l.itemId] || 0) + l.cents;
  state.spent[businessId] = { day: G.day, cents: (s && s.day === G.day ? s.cents : 0) + cents, items };
}

export function autoStockOn(businessId) {
  return procurementState().enabled[businessId] === true;
}

// patch: { on, budgetCents }. Changing the budget never places or cancels
// an order by itself: the next hourly run uses what is left of it.
export function setAutoStock(businessId, patch) {
  if (!ledgerFor(businessId)) return false;
  const state = procurementState();
  if (typeof patch.on === 'boolean') {
    if (patch.on) state.enabled[businessId] = true;
    else delete state.enabled[businessId];
  }
  if (Number.isFinite(patch.budgetCents) && patch.budgetCents >= 0) state.limits[businessId] = Math.round(patch.budgetCents);
  G.uiDirty = true;
  requestSave('procurement');
  return true;
}

// ─── Ordering ──────────────────────────────────────────────

function bookedStops(supplierId, except = null) {
  const orders = procurementState().orders;
  return (day, windowId) => orders.filter(o => o !== except && isPending(o) && o.supplierId === supplierId
    && o.day === day && o.window === windowId).length;
}

// What an order would cost and when it would arrive, without placing it.
// lines: [{ itemId, qty }]. reason: unknown_business | unknown_supplier |
// not_stocked | invalid_quantity | storeroom_full | no_window | insufficient_funds
export function quoteOrder(businessId, supplierId, lines) {
  const items = stockItems(businessId);
  const supplier = supplierDef(supplierId);
  if (!items.length || !ledgerFor(businessId)) return { ok: false, reason: 'unknown_business' };
  if (!supplier) return { ok: false, reason: 'unknown_supplier' };
  const clean = [];
  for (const l of lines) {
    const item = items.find(i => i.id === l.itemId);
    if (!item || !suppliersFor(businessId, l.itemId).includes(supplierId)) return { ok: false, reason: 'not_stocked' };
    if (!Number.isInteger(l.qty) || l.qty <= 0) return { ok: false, reason: 'invalid_quantity' };
    if (l.qty > item.space) return { ok: false, reason: 'storeroom_full', itemId: l.itemId };
    clean.push({ itemId: l.itemId, qty: l.qty, goodsCents: l.qty * item.unitCents });
  }
  if (!clean.length) return { ok: false, reason: 'invalid_quantity' };
  const goodsCents = clean.reduce((s, l) => s + l.goodsCents, 0);
  const feeCents = deliveryFeeCents(supplier, goodsCents);
  const totalCents = goodsCents + feeCents;
  const slot = scheduleDelivery(supplierId, { day: G.day, earliest: now() + supplier.leadHours }, bookedStops(supplierId));
  const base = { lines: clean, goodsCents, feeCents, totalCents, slot };
  if (!slot) return { ok: false, reason: 'no_window', ...base };
  const cashCents = toCents(G.money);
  if (cashCents < totalCents) return { ok: false, reason: 'insufficient_funds', shortfallCents: totalCents - cashCents, ...base };
  return { ok: true, ...base };
}

// Pays for an order now and books its delivery.
export function placeOrder(businessId, supplierId, lines, { auto = false, quiet = false } = {}) {
  const q = quoteOrder(businessId, supplierId, lines);
  if (!q.ok) {
    if (!quiet) showToast(`❌ ${S().reasons[q.reason] || q.reason}`);
    return q;
  }
  const state = procurementState();
  const L = ledgerFor(businessId);
  G.money = fromCents(toCents(G.money) - q.totalCents);
  L.today.purchasesCents += q.totalCents;
  L.lifetime.purchasesCents += q.totalCents;
  const order = {
    id: state.nextId++,
    businessId, supplierId, lines: q.lines,
    goodsCents: q.goodsCents, feeCents: q.feeCents, auto,
    placedDay: G.day, placedHour: gameHour(),
    day: q.slot.day, window: q.slot.window, hour: q.slot.hour,
    rolled: 0, status: 'scheduled',
  };
  state.orders.push(order);
  G.uiDirty = true;
  requestSave('stock_order');
  if (!quiet) {
    showToast(fill(S().placed, { supplier: supplierDef(supplierId).name, amount: money(q.totalCents), eta: etaText(order) }), { kind: 'success' });
  }
  return { ok: true, order, totalCents: q.totalCents };
}

function archive(order, outcome, reason = null) {
  const state = procurementState();
  state.orders = state.orders.filter(o => o !== order);
  const { status, window, placedHour, ...rest } = order;
  state.history.push({ ...rest, outcome, reason });
  if (state.history.length > PROCUREMENT.historyMax) state.history.splice(0, state.history.length - PROCUREMENT.historyMax);
  G.uiDirty = true;
  requestSave('procurement');
}

// Gives the money back and books it as a purchase return.
function refund(order, cents) {
  if (cents <= 0) return;
  G.money = fromCents(toCents(G.money) + cents);
  const L = ledgerFor(order.businessId);
  if (L) {
    L.today.purchasesCents -= cents;
    L.lifetime.purchasesCents -= cents;
  }
}

// The player may cancel an order until the truck is on its way.
export function cancelDelivery(orderId, reason = 'player') {
  const order = procurementState().orders.find(o => o.id === orderId);
  if (!order || (reason === 'player' && order.status !== 'scheduled')) return { ok: false, reason: 'not_cancellable' };
  const cents = order.goodsCents + order.feeCents;
  refund(order, cents);
  archive(order, 'cancelled', reason);
  if (reason !== 'player') {
    showToast(fill(S().cancelled, { supplier: supplierDef(order.supplierId)?.name || '', business: businessName(order.businessId), amount: money(cents) }), { kind: 'warning' });
  }
  return { ok: true, refundCents: cents };
}

// ─── Deliveries ────────────────────────────────────────────

function deliver(order) {
  const costs = landedCosts(order.lines, order.feeCents);
  let units = 0, returned = 0;
  order.lines.forEach((l, i) => {
    let ok = false;
    if (G.business?.businessId === order.businessId) {
      ok = receiveStock(getBusinessDef(), G.business, l.itemId, l.qty, costs[i]);
    } else if (foodLedger(order.businessId)) {
      ok = receiveIngredients(foodDef(order.businessId), foodLedger(order.businessId), l.itemId, l.qty, costs[i]);
    }
    if (ok) units += l.qty; else returned += costs[i];
  });
  refund(order, returned);
  archive(order, 'delivered');
  showToast(fill(S().delivered, { supplier: supplierDef(order.supplierId)?.name || '', units, business: businessName(order.businessId) }), { kind: 'success' });
}

function miss(order) {
  const slot = order.rolled < PROCUREMENT.maxRolls ? rollDelivery(order, bookedStops(order.supplierId, order)) : null;
  if (!slot) { cancelDelivery(order.id, 'missed'); return; }
  const missed = windowDef(order.window);
  Object.assign(order, { day: slot.day, window: slot.window, hour: slot.hour, rolled: order.rolled + 1, status: 'scheduled' });
  showToast(fill(S().missed, {
    business: businessName(order.businessId), from: clockText(missed.from), to: clockText(missed.to), eta: etaText(order),
  }), { kind: 'warning' });
  G.uiDirty = true;
  requestSave('procurement');
}

// A delivery that is due arrives, or is missed when the business is
// closed. A business that is no longer owned gets its money back.
function arrive(order) {
  const rec = getBusinessRecord(order.businessId);
  if (!rec || !ledgerFor(order.businessId)) { cancelDelivery(order.id, 'gone'); return; }
  if (rec.status === 'closed') { miss(order); return; }
  deliver(order);
}

// Moves every order on: on its way once its window opens, then arrives.
// Missed deliveries may come due again at once after time away; each is
// handled until it is in the future or done.
export function processDeliveries() {
  const t = now();
  for (const order of [...procurementState().orders]) {
    for (let i = 0; i <= PROCUREMENT.maxRolls + 1 && isPending(order); i++) {
      const w = windowDef(order.window);
      if (order.status === 'scheduled' && w
        && t >= onTheWayFrom(tradingTime(order.day, order.hour), placedTime(order), tradingTime(order.day, w.from), PROCUREMENT.trucks)) {
        order.status = 'on_the_way';
        G.uiDirty = true;
      }
      if (t < tradingTime(order.day, order.hour)) break;
      arrive(order);
      if (!procurementState().orders.includes(order)) break;
    }
  }
}

// ─── Daily Auto-Stock ──────────────────────────────────────

// Notices already shown, so each says its piece once a day. Display only:
// after a reload a notice may show once more.
const noted = new Set();
// Days running an item could not be restocked before it is flagged.
const AUTO_SHORT_DAYS = 3;

function noteOnce(key, text, kind = 'warning') {
  const k = `${key}:${G.day}`;
  if (noted.has(k)) return;
  noted.add(k);
  showToast(text, { kind });
}

// Whether auto-stock is running at a business: switched on and trading.
export function autoOrderingAt(businessId) {
  return autoStockOn(businessId) && isOperational(businessId);
}

// Cash auto-stock may use: everything above the running costs every
// business will be charged at today's close.
export function autoStockCashCents() {
  return Math.max(0, toCents(G.money) - Math.round(townshipDailyCosts() * 100));
}

function supplierFree(businessId, supplierId) {
  const s = supplierDef(supplierId);
  return !!s && !!scheduleDelivery(supplierId, { day: G.day, earliest: now() + s.leadHours }, bookedStops(supplierId));
}

// Items that could not be restocked: counted once per day while short,
// cleared when the item is ordered.
function trackShort(businessId, deferred, orderedIds) {
  const state = procurementState();
  const short = state.short[businessId] || (state.short[businessId] = {});
  for (const id of orderedIds) delete short[id];
  for (const d of deferred) {
    if (d.qty > 0) continue;
    const s = short[d.itemId];
    if (!s) short[d.itemId] = { day: G.day, days: 1 };
    else if (s.day !== G.day) short[d.itemId] = { day: G.day, days: s.days + 1 };
  }
}

function itemName(businessId, itemId) {
  return stockItems(businessId).find(i => i.id === itemId)?.name || itemId;
}

function announceDeferred(businessId, deferred) {
  const T = S().auto;
  const business = businessName(businessId);
  const by = {};
  for (const d of deferred) (by[d.reason] ||= []).push(itemName(businessId, d.itemId));
  for (const [reason, names] of Object.entries(by)) {
    noteOnce(`defer:${businessId}:${reason}`, fill(T.deferred[reason], { business, items: names.join(', ') }));
  }
  const short = procurementState().short[businessId] || {};
  for (const [itemId, s] of Object.entries(short)) {
    if (s.days >= AUTO_SHORT_DAYS) noteOnce(`short:${businessId}:${itemId}`, fill(T.repeatedShort, { business, item: itemName(businessId, itemId), days: s.days }));
  }
}

// One business's hourly run (procurement-rules.js planAutoStock): one order
// per supplier, within what is left of today's budget and the cash above
// today's running costs. Items already on order are never ordered again.
export function autoOrderFor(businessId) {
  const state = procurementState();
  const items = stockItems(businessId).map(item => ({ ...item, setting: itemSetting(businessId, item) }));
  const budgetLeftCents = Math.max(0, spendLimitCents(businessId) - autoSpentTodayCents(businessId));
  const plan = planAutoStock(items, {
    budgetLeftCents,
    cashLeftCents: autoStockCashCents(),
    spentByItem: spentByItemToday(businessId),
    supplier: supplierDef,
    available: id => supplierFree(businessId, id),
  });
  const placed = [];
  const orderedIds = [];
  const deferred = [...plan.deferred];
  for (const o of plan.orders) {
    const r = placeOrder(businessId, o.supplierId, o.lines.map(l => ({ itemId: l.itemId, qty: l.qty })), { auto: true, quiet: true });
    if (!r.ok) {
      for (const l of o.lines) deferred.push({ itemId: l.itemId, reason: r.reason === 'insufficient_funds' ? 'cash' : r.reason === 'no_window' ? 'supplier' : 'space', qty: 0, wanted: l.qty });
      continue;
    }
    const costs = landedCosts(r.order.lines, r.order.feeCents);
    addAutoSpent(businessId, r.totalCents, r.order.lines.map((l, i) => ({ itemId: l.itemId, cents: costs[i] })));
    placed.push(r.order);
    orderedIds.push(...r.order.lines.map(l => l.itemId));
    const what = r.order.lines.map(l => `${l.qty} × ${itemName(businessId, l.itemId)}`).join(', ');
    showToast(fill(S().autoPlaced, {
      what, business: businessName(businessId), supplier: supplierDef(o.supplierId).name,
      amount: money(r.totalCents), eta: etaText(r.order),
    }), { kind: 'info' });
  }
  state.deferred[businessId] = { day: G.day, hour: gameHour(), items: deferred };
  trackShort(businessId, deferred, orderedIds);
  if (deferred.length) announceDeferred(businessId, deferred);
  if (spendLimitCents(businessId) - autoSpentTodayCents(businessId) <= 0 || deferred.some(d => d.reason === 'budget')) {
    noteOnce(`budget:${businessId}`, fill(S().auto.budgetReached, { business: businessName(businessId) }));
  }
  if (placed.length || deferred.length) requestSave('procurement');
  return placed;
}

export function runAutoOrders() {
  const placed = [];
  for (const id of ownedBusinessIds()) if (autoOrderingAt(id)) placed.push(...autoOrderFor(id));
  return placed;
}

// After a day closes: tell the player when the books show a gross profit
// but a net loss, and when the auto-stock budget went mostly on slow
// sellers (an item that took over half of it and holds days of stock).
export function autoStockDayClose(day) {
  const T = S().auto;
  for (const id of ownedBusinessIds()) {
    const y = ledgerFor(id)?.yesterday;
    if (y && y.revenueCents > 0 && y.grossCents > 0 && y.netCents < 0) {
      showToast(fill(T.grossButLoss, { business: businessName(id), gross: money(y.grossCents), net: money(y.netCents) }), { kind: 'warning' });
    }
    const s = procurementState().spent[id];
    if (!s || s.day !== day || s.cents <= 0) continue;
    const slow = slowSeller(id, s);
    if (slow) showToast(fill(T.slowSpend, { business: businessName(id), item: slow.name, share: slow.share, days: slow.days }), { kind: 'warning' });
  }
}

function slowSeller(businessId, spent) {
  for (const [itemId, cents] of Object.entries(spent.items || {})) {
    const share = cents / spent.cents;
    if (share < 0.5) continue;
    const rate = dailySales(businessId, itemId);
    const item = stockItems(businessId).find(i => i.id === itemId);
    if (!item) continue;
    const days = rate > 0 ? item.held / rate : Infinity;
    if (days >= 5) return { name: item.name, share: Math.round(share * 100), days: Number.isFinite(days) ? Math.round(days) : '∞' };
  }
  return null;
}

// Units a day an item sold or was used while it was in stock.
function dailySales(businessId, itemId) {
  const L = ledgerFor(businessId);
  const s = L?.products?.[itemId] || L?.ingredients?.[itemId];
  const st = s?.inStock;
  if (!st || !(st.ticks > 0)) return 0;
  const used = (s.soldTotal ?? s.usedTotal ?? 0) - (st.from || 0);
  return Math.max(0, used) / (st.ticks / ECONOMY.day_ticks);
}

let lastHourKey = null;

// Every frame of a township run: deliveries, then auto-orders on the hour.
export function tickProcurement() {
  if (!G.businessRun || !G.empire) return;
  processDeliveries();
  const key = G.day * 100 + Math.floor(gameHour());
  if (key === lastHourKey) return;
  lastHourKey = key;
  runAutoOrders();
}

// ─── Panel data ────────────────────────────────────────────

export function getProcurementView(businessId) {
  const state = procurementState();
  const items = stockItems(businessId).map(item => {
    const setting = itemSetting(businessId, item);
    const next = state.orders.find(o => o.businessId === businessId && isPending(o) && o.lines.some(l => l.itemId === item.id));
    return {
      ...item, setting, suppliers: suppliersFor(businessId, item.id),
      orderQty: Math.max(0, Math.min(setting.target - item.held - item.pending, item.space)),
      next,
    };
  });
  const orders = state.orders.filter(o => o.businessId === businessId);
  const limitCents = spendLimitCents(businessId);
  const spentCents = autoSpentTodayCents(businessId);
  const def = state.deferred[businessId];
  const short = state.short[businessId] || {};
  return {
    businessId,
    items,
    orders,
    history: state.history.filter(h => h.businessId === businessId).slice().reverse(),
    limitCents,
    spentCents,
    leftCents: Math.max(0, limitCents - spentCents),
    pendingCents: orders.reduce((s, o) => s + o.goodsCents + o.feeCents, 0),
    stockSpentTodayCents: ledgerFor(businessId)?.today?.purchasesCents || 0,
    cashForStockCents: autoStockCashCents(),
    deferred: def && def.day === G.day ? def.items : [],
    short: Object.entries(short).filter(([, s]) => s.days >= AUTO_SHORT_DAYS).map(([itemId, s]) => ({ itemId, days: s.days })),
    autoOn: autoStockOn(businessId),
    autoRunning: autoOrderingAt(businessId),
    clock: gameClockText(),
  };
}
