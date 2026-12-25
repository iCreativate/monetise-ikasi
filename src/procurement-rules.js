// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Procurement rules
// ═══════════════════════════════════════════════════════════════
// Pure rules for ordering stock from suppliers: the game clock, delivery
// windows and stops, delivery fees, how a fee is spread over the goods,
// auto-order sizing within a spending limit, and cleaning saved state.
// No game state is read here; procurement.js applies the rules
// (docs/PROCUREMENT.md).

import { PROCUREMENT as P } from './procurement-config.js';

const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const isInt = x => Number.isInteger(x);
const ORDER_STATUSES = ['scheduled', 'on_the_way'];
const OUTCOMES = ['delivered', 'cancelled'];

// enabled: { businessId: true } where Daily Auto-Stock is on. limits: each
// business's daily auto-stock budget. spent: { businessId: { day, cents,
// items: { itemId: cents } } }, so a new day starts a fresh allowance.
// deferred: the last run's needs that could not be ordered. short: per
// item, how many days running it could not be restocked.
export function emptyProcurement() {
  return { orders: [], history: [], settings: {}, limits: {}, spent: {}, enabled: {}, deferred: {}, short: {}, nextId: 1 };
}

// ─── Clock ─────────────────────────────────────────────────

const span = () => P.clock.closeHour - P.clock.openHour;

// Game hour (openHour to closeHour, fractional) at a tick of the day.
export function hourAt(dayTicks, dayLen) {
  return P.clock.openHour + Math.max(0, Math.min(1, dayTicks / dayLen)) * span();
}

// Tick of the day at a game hour.
export function ticksAt(hour, dayLen) {
  return ((hour - P.clock.openHour) / span()) * dayLen;
}

export function clockText(hour) {
  const m = Math.floor(hour * 60 + 1e-6);
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

// Trading hours since day 1 opened. The night between days takes no time.
export function tradingTime(day, hour) {
  return (day - 1) * span() + (hour - P.clock.openHour);
}

// ─── Suppliers and windows ─────────────────────────────────

export function windowDef(id) {
  return P.windows.find(w => w.id === id) || null;
}

export function supplierDef(id) {
  return P.suppliers[id] || null;
}

// Suppliers that stock an item for a business, the default first.
export function suppliersFor(businessId, itemId) {
  const b = P.businesses[businessId];
  if (!b) return [];
  const list = b.items[itemId] || [b.default];
  return list.filter(id => P.suppliers[id]);
}

export function deliveryFeeCents(supplier, goodsCents) {
  if (!supplier) return 0;
  return goodsCents >= supplier.freeOverCents ? 0 : supplier.feeCents;
}

// The first free stop with a supplier at or after `earliest` (trading
// hours, tradingTime). booked(day, windowId) is how many stops that
// supplier already has in that window. Returns { day, window, hour } or null.
export function scheduleDelivery(supplierId, { day, earliest }, booked) {
  const s = supplierDef(supplierId);
  if (!s) return null;
  const stopH = P.stopMinutes / 60;
  for (let d = Math.max(1, day); d <= day + P.maxDaysAhead; d++) {
    for (const w of P.windows) {
      if (!s.windows.includes(w.id)) continue;
      const start = w.from + booked(d, w.id) * stopH;
      const notBefore = earliest - tradingTime(d, P.clock.openHour) + P.clock.openHour;
      const hour = Math.ceil(Math.max(start, notBefore) * 12 - 1e-9) / 12;
      if (hour <= w.to - stopH) return { day: d, window: w.id, hour };
    }
  }
  return null;
}

// A missed delivery goes to the first window after the one it missed.
export function rollDelivery(order, booked) {
  const w = windowDef(order.window);
  if (!w) return null;
  return scheduleDelivery(order.supplierId, { day: order.day, earliest: tradingTime(order.day, w.to) }, booked);
}

// The delivery fee spread over the lines by value; the shares add up to
// the fee exactly. Returns each line's landed cost in cents.
export function landedCosts(lines, feeCents) {
  const goods = lines.reduce((s, l) => s + l.goodsCents, 0);
  let left = feeCents;
  return lines.map((l, i) => {
    const share = i === lines.length - 1 ? left : goods > 0 ? Math.floor((feeCents * l.goodsCents) / goods) : 0;
    left -= share;
    return l.goodsCents + share;
  });
}

// ─── Auto-ordering ─────────────────────────────────────────

// item: { reorderQty, cap } where cap is the most the business can hold.
// By default an item is reordered at half its usual order, up to two
// orders; max is the most auto-stock will ever hold (cap by default);
// dayCapCents 0 means no per-item daily spending cap.
export function defaultSetting(item) {
  const cap = Math.max(1, item.cap);
  const min = Math.max(0, Math.min(cap - 1, Math.ceil(item.reorderQty / 2)));
  const target = Math.min(cap, Math.max(min + 1, item.reorderQty * 2));
  return { auto: true, min, target, max: cap, dayCapCents: 0, supplier: null, priority: 'normal' };
}

// The saved setting fitted to the item: 0 <= min < target <= max <= cap,
// and a supplier that stocks the item.
export function fitSetting(saved, item, suppliers) {
  const base = defaultSetting(item);
  if (!isObj(saved)) return { ...base, supplier: suppliers[0] || null };
  const cap = Math.max(1, item.cap);
  const max = isInt(saved.max) ? Math.max(1, Math.min(cap, saved.max)) : cap;
  const target = isInt(saved.target) ? Math.max(1, Math.min(max, saved.target)) : Math.min(max, base.target);
  const min = isInt(saved.min) ? Math.max(0, Math.min(target - 1, saved.min)) : Math.min(base.min, target - 1);
  return {
    auto: typeof saved.auto === 'boolean' ? saved.auto : base.auto,
    min,
    target,
    max,
    dayCapCents: Number.isFinite(saved.dayCapCents) && saved.dayCapCents > 0 ? Math.round(saved.dayCapCents) : 0,
    supplier: suppliers.includes(saved.supplier) ? saved.supplier : suppliers[0] || null,
    priority: P.priorities.includes(saved.priority) ? saved.priority : base.priority,
  };
}

// Units to order for one item: nothing while an order for it is on its
// way or while stock is above the minimum; otherwise up to the target,
// within the storeroom space.
export function autoOrderQty(setting, { held, pending, space }) {
  if (!setting.auto || pending > 0 || held > setting.min) return 0;
  return Math.max(0, Math.min(setting.target - held, space));
}

// One supplier's lines, highest priority first, trimmed so goods plus the
// delivery fee stay within limitCents. lines: [{ itemId, qty, unitCents,
// priority }]. Returns { lines: [{ itemId, qty, goodsCents }], goodsCents,
// feeCents, trimmed }.
export function fitToLimit(lines, supplier, limitCents) {
  const rank = p => Math.max(0, P.priorities.indexOf(p));
  const sorted = [...lines].sort((a, b) => rank(a.priority) - rank(b.priority));
  const out = [];
  let goods = 0, trimmed = false;
  for (const l of sorted) {
    const room = limitCents - goods - supplier.feeCents;
    const qty = l.unitCents > 0 ? Math.min(l.qty, Math.floor(room / l.unitCents)) : 0;
    if (qty < l.qty) trimmed = true;
    if (qty <= 0) continue;
    out.push({ itemId: l.itemId, qty, goodsCents: qty * l.unitCents });
    goods += qty * l.unitCents;
  }
  return { lines: out, goodsCents: goods, feeCents: out.length ? deliveryFeeCents(supplier, goods) : 0, trimmed };
}

// ─── Daily Auto-Stock plan ─────────────────────────────────

const rankOf = p => Math.max(0, P.priorities.indexOf(p));

// Units auto-stock wants for an item now (pending is already 0 when asked):
// up to its target, never past its maximum or the storeroom space.
function wantedQty(item, s) {
  return Math.max(0, Math.min(s.target - item.held, s.max - item.held, item.space));
}

// One business's auto-stock run. An item at or below its minimum with
// nothing on order triggers an order from its supplier; that order also
// tops up the supplier's other auto items below their target, so stock
// arrives in one delivery instead of several that each pay a fee.
// Triggered items go first, then by priority. Within what is left of the
// budget and the cash available, every triggered item is first lifted just
// above its minimum, then all lines are filled toward their target; the
// supplier's fee is reserved with its first line (dropped again when the
// goods reach free delivery).
//   items: [{ id, held, pending, space, unitCents, setting }]
//   ctx: { budgetLeftCents, cashLeftCents, spentByItem: { id: cents },
//          supplier(id) -> def, available(supplierId) -> bool }
// Returns { orders: [{ supplierId, lines: [{ itemId, qty, goodsCents }],
// goodsCents, feeCents }], deferred: [{ itemId, reason, qty, wanted }] }.
// reason: budget | cash | daily_cap | space | supplier
export function planAutoStock(items, ctx) {
  const deferred = [];
  const lines = [];
  const triggered = new Set();
  for (const item of items) {
    const s = item.setting;
    if (!s?.auto || item.pending > 0 || !s.supplier || item.held > s.min) continue;
    if (!ctx.available(s.supplier)) { deferred.push({ itemId: item.id, reason: 'supplier', qty: 0, wanted: s.target - item.held }); continue; }
    if (item.space < 1 || s.max <= item.held) { deferred.push({ itemId: item.id, reason: 'space', qty: 0, wanted: s.target - item.held }); continue; }
    triggered.add(s.supplier);
    lines.push({ item, trigger: true });
  }
  for (const item of items) {
    const s = item.setting;
    if (!s?.auto || item.pending > 0 || !triggered.has(s.supplier) || item.held <= s.min || item.held >= s.target) continue;
    lines.push({ item, trigger: false });
  }
  lines.sort((a, b) => (b.trigger - a.trigger) || (rankOf(a.item.setting.priority) - rankOf(b.item.setting.priority)));

  const budgetLeft = Math.max(0, ctx.budgetLeftCents);
  const cashLeft = Math.max(0, ctx.cashLeftCents);
  let room = Math.min(budgetLeft, cashLeft);
  const bySupplier = {};
  const got = new Map();
  const capped = new Set();
  // Adds up to `units` more of an item, within what is left and its cap.
  const allot = (item, units) => {
    const s = item.setting;
    const sup = ctx.supplier(s.supplier);
    if (units <= 0 || !sup || item.unitCents <= 0) return;
    const has = got.get(item.id) || 0;
    const feeNeeded = bySupplier[s.supplier] ? 0 : sup.feeCents;
    let qty = Math.min(units, Math.floor((room - feeNeeded) / item.unitCents));
    if (s.dayCapCents > 0) {
      const capLeft = s.dayCapCents - (ctx.spentByItem?.[item.id] || 0) - has * item.unitCents;
      const byCap = Math.floor(Math.max(0, capLeft) / item.unitCents);
      if (byCap < qty) { qty = byCap; capped.add(item.id); }
    }
    if (qty <= 0) return;
    const o = bySupplier[s.supplier] || (bySupplier[s.supplier] = { supplierId: s.supplier, lines: [], goodsCents: 0, feeCents: 0 });
    o.goodsCents += qty * item.unitCents;
    room -= qty * item.unitCents + feeNeeded;
    got.set(item.id, has + qty);
  };
  // Every low item is lifted just above its minimum before any is filled
  // to target, so one product cannot use the budget another needs.
  for (const { item, trigger } of lines) {
    if (trigger) allot(item, Math.min(wantedQty(item, item.setting), item.setting.min + 1 - item.held));
  }
  for (const { item } of lines) allot(item, wantedQty(item, item.setting) - (got.get(item.id) || 0));

  const reason = budgetLeft <= cashLeft ? 'budget' : 'cash';
  for (const { item, trigger } of lines) {
    const qty = got.get(item.id) || 0;
    const wanted = wantedQty(item, item.setting);
    if (trigger && qty < wanted && (qty === 0 || capped.has(item.id) || item.held + qty <= item.setting.min)) {
      deferred.push({ itemId: item.id, reason: capped.has(item.id) ? 'daily_cap' : reason, qty, wanted });
    }
  }
  const orders = Object.values(bySupplier).map(o => {
    const sup = ctx.supplier(o.supplierId);
    const own = lines.filter(l => l.item.setting.supplier === o.supplierId && got.get(l.item.id) > 0);
    const out = own.map(({ item }) => ({ itemId: item.id, qty: got.get(item.id), goodsCents: got.get(item.id) * item.unitCents }));
    return { supplierId: o.supplierId, lines: out, goodsCents: o.goodsCents, feeCents: deliveryFeeCents(sup, o.goodsCents) };
  });
  return { orders, deferred };
}

// ─── Orders ────────────────────────────────────────────────

export function isPending(order) {
  return ORDER_STATUSES.includes(order?.status);
}

// Units of an item on order for a business and not yet delivered.
export function pendingUnits(state, businessId, itemId) {
  let n = 0;
  for (const o of state?.orders || []) {
    if (o.businessId !== businessId || !isPending(o)) continue;
    for (const l of o.lines) if (l.itemId === itemId) n += l.qty;
  }
  return n;
}

// ─── Saved state ───────────────────────────────────────────

const cents = x => (Number.isFinite(x) ? Math.max(0, Math.round(x)) : 0);
const posInt = x => (isInt(x) && x > 0 ? x : 0);

function cleanLines(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter(l => isObj(l) && typeof l.itemId === 'string' && posInt(l.qty) > 0)
    .map(l => ({ itemId: l.itemId, qty: l.qty, goodsCents: cents(l.goodsCents) }));
}

function cleanOrder(o, businesses) {
  if (!isObj(o) || !businesses[o.businessId] || !supplierDef(o.supplierId)) return null;
  const lines = cleanLines(o.lines);
  if (!lines.length || !posInt(o.id)) return null;
  return {
    id: o.id,
    businessId: o.businessId,
    supplierId: o.supplierId,
    lines,
    goodsCents: lines.reduce((s, l) => s + l.goodsCents, 0),
    feeCents: cents(o.feeCents),
    auto: o.auto === true,
    placedDay: posInt(o.placedDay) || 1,
    placedHour: Number.isFinite(o.placedHour) ? o.placedHour : P.clock.openHour,
    day: posInt(o.day) || 1,
    window: windowDef(o.window) ? o.window : P.windows[0].id,
    hour: Number.isFinite(o.hour) ? o.hour : P.windows[0].from,
    rolled: isInt(o.rolled) && o.rolled > 0 ? o.rolled : 0,
    status: ORDER_STATUSES.includes(o.status) ? o.status : 'scheduled',
  };
}

function cleanHistory(h, businesses) {
  if (!isObj(h) || typeof h.businessId !== 'string' || !OUTCOMES.includes(h.outcome)) return null;
  return {
    id: posInt(h.id),
    businessId: h.businessId,
    supplierId: typeof h.supplierId === 'string' ? h.supplierId : '',
    lines: cleanLines(h.lines),
    goodsCents: cents(h.goodsCents),
    feeCents: cents(h.feeCents),
    auto: h.auto === true,
    placedDay: posInt(h.placedDay) || 1,
    day: posInt(h.day) || 1,
    hour: Number.isFinite(h.hour) ? h.hour : P.clock.openHour,
    rolled: isInt(h.rolled) && h.rolled > 0 ? h.rolled : 0,
    outcome: h.outcome,
    reason: typeof h.reason === 'string' ? h.reason : null,
    known: !!businesses[h.businessId],
  };
}

const SETTING_KEYS = ['auto', 'min', 'target', 'max', 'dayCapCents', 'supplier', 'priority'];
const DEFER_REASONS = ['budget', 'cash', 'daily_cap', 'space', 'supplier'];

// Orders and settings only for owned businesses; unknown suppliers dropped.
export function normaliseProcurement(raw, businesses = {}) {
  const base = emptyProcurement();
  if (!isObj(raw)) return base;
  const orders = (Array.isArray(raw.orders) ? raw.orders : []).map(o => cleanOrder(o, businesses)).filter(Boolean);
  const history = (Array.isArray(raw.history) ? raw.history : []).map(h => cleanHistory(h, businesses))
    .filter(Boolean).map(({ known, ...h }) => h).slice(-P.historyMax);
  const settings = {};
  for (const [id, items] of Object.entries(isObj(raw.settings) ? raw.settings : {})) {
    if (!businesses[id] || !isObj(items)) continue;
    settings[id] = {};
    for (const [itemId, s] of Object.entries(items)) {
      if (!isObj(s)) continue;
      const out = {};
      for (const k of SETTING_KEYS) if (s[k] !== undefined) out[k] = s[k];
      settings[id][itemId] = out;
    }
  }
  const limits = {};
  for (const [id, c] of Object.entries(isObj(raw.limits) ? raw.limits : {})) if (businesses[id] && Number.isFinite(c)) limits[id] = cents(c);
  const spent = {};
  for (const [id, s] of Object.entries(isObj(raw.spent) ? raw.spent : {})) {
    if (!businesses[id] || !isObj(s) || !posInt(s.day)) continue;
    const items = {};
    for (const [itemId, c] of Object.entries(isObj(s.items) ? s.items : {})) if (Number.isFinite(c) && c > 0) items[itemId] = cents(c);
    spent[id] = { day: s.day, cents: cents(s.cents), items };
  }
  const enabled = {};
  for (const [id, on] of Object.entries(isObj(raw.enabled) ? raw.enabled : {})) if (businesses[id] && on === true) enabled[id] = true;
  const deferred = {};
  for (const [id, d] of Object.entries(isObj(raw.deferred) ? raw.deferred : {})) {
    if (!businesses[id] || !isObj(d) || !posInt(d.day)) continue;
    const list = (Array.isArray(d.items) ? d.items : [])
      .filter(x => isObj(x) && typeof x.itemId === 'string' && DEFER_REASONS.includes(x.reason))
      .map(x => ({ itemId: x.itemId, reason: x.reason, qty: isInt(x.qty) && x.qty > 0 ? x.qty : 0, wanted: isInt(x.wanted) && x.wanted > 0 ? x.wanted : 0 }));
    deferred[id] = { day: d.day, hour: Number.isFinite(d.hour) ? d.hour : P.clock.openHour, items: list };
  }
  const short = {};
  for (const [id, items] of Object.entries(isObj(raw.short) ? raw.short : {})) {
    if (!businesses[id] || !isObj(items)) continue;
    short[id] = {};
    for (const [itemId, s] of Object.entries(items)) {
      if (isObj(s) && posInt(s.day) && posInt(s.days)) short[id][itemId] = { day: s.day, days: s.days };
    }
  }
  const maxId = Math.max(0, ...orders.map(o => o.id), ...history.map(h => h.id));
  return { orders, history, settings, limits, spent, enabled, deferred, short, nextId: Math.max(maxId + 1, posInt(raw.nextId) || 1) };
}
