// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Food and service businesses at runtime
// ═══════════════════════════════════════════════════════════════
// Connects the kitchen ledger (kitchen.js, cents) to the game. Each food
// business's ledger is G.ledgers[id]; the orders being taken, cooked and
// collected are in G.orders (not saved, like the customers on the map).
// Ingredients are paid from G.money; customers (food-customer.js) order at
// the hatch and pay when they collect; cooks on shift work off the kitchen
// queue; each business's day close books its own running costs.
// A service business (the barber) runs on the same engine: its services
// are menu items, its consumables ingredients and its barbers cooks.
// docs/KOTA_BUSINESS.md, docs/BARBER_BUSINESS.md

import { G } from './game.js';
import { ECONOMY } from './config.js';
import { BUSINESSES, FINANCE } from './business-config.js';
import { toCents, fromCents, countLostReason, countWork, countInStock } from './inventory.js';
import { businessCostLines, todayCostLines, allCostLines, costTotalCents } from './finance.js';
import { workingFittings, brokenEquipment, cookingSlow } from './equipment.js';
import { spoilFoodLedger } from './spoilage.js';
import { unpaidSlowFactor } from './payroll.js';
import { trafficFactor, saleReputationFactor } from './pricing.js';
import {
  createFoodLedger, buyIngredients, affordableIngredientQty, ingredientSpace, reservedUnits, portionsLeft,
  startCooking, newTxId, sellOrder, wasteOrder, recordLostSale, closeFoodDay, ingredientValueCents,
  ingredientStatus, lowIngredients, orderTotalCents, menuItem,
} from './kitchen.js';
import { getCatalogEntry, isOrderModel } from './business-registry.js';
import { resolveBusinessDef, isOperational, ownedBusinessIds, ownedFittings } from './empire.js';
import { emptyBusinessExtras, hireRoleStaff } from './business.js';
import { getPremisesRoom } from './world.js';
import { toScreen } from './engine.js';
import { createParticle } from './simulation.js';
import { showToast } from './ui/toast.js';
import { formatMoney } from './format.js';
import { requestSave } from './save-events.js';
import { pendingUnits } from './procurement-rules.js';
import { spawnFoodCustomer } from './food-customer.js';

// Why a customer left without buying (customerStats.lost).
export const FOOD_LOST_REASONS = ['out_of_stock', 'budget', 'not_on_menu', 'impatient', 'closed'];

export function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

export function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function withWallet(fn) {
  const wallet = { cents: toCents(G.money) };
  const result = fn(wallet);
  if (result.ok) {
    G.money = fromCents(wallet.cents);
    G.uiDirty = true;
  }
  return result;
}

// ─── Lookup ────────────────────────────────────────────────

export function isFoodBusiness(id) {
  return isOrderModel(BUSINESSES[getCatalogEntry(id)?.playableDef]?.model);
}

// The live definition, with the owned upgrades and premises level.
export function foodDef(id) {
  return isFoodBusiness(id) ? resolveBusinessDef(getCatalogEntry(id).playableDef) : null;
}

export function foodLedger(id) {
  return G.ledgers?.[id] || null;
}

export function foodBusinessIds() {
  return ownedBusinessIds().filter(id => foodLedger(id) && isFoodBusiness(id));
}

export function emptyFoodCustomerStats() {
  const lost = {};
  for (const r of FOOD_LOST_REASONS) lost[r] = 0;
  return { arrived: 0, served: 0, lost };
}

// A newly bought food business: an empty storeroom and no staff.
export function createFoodBusiness(id, def) {
  const L = createFoodLedger(def, id);
  L.customerStats = emptyFoodCustomerStats();
  Object.assign(L, emptyBusinessExtras());
  if (!G.ledgers) G.ledgers = {};
  G.ledgers[id] = L;
  G.uiDirty = true;
  return L;
}

// ─── Staff ─────────────────────────────────────────────────

export function foodStaff(id) {
  return G.agents.filter(a => a.businessId === id);
}

// Hires one person in a staff role: they walk to their station, or are at
// their fixed post when the premises has one. who: { characterId, name }
// (ownership.js checkHire picks them); the role's first cast member by default.
export function hireFoodStaff(id, def, roleKey, spawn, who = null) {
  const s = def.staff[roleKey];
  const first = s.cast?.[0];
  return hireRoleStaff(id, def, roleKey, spawn, who || { characterId: first?.characterId || s.characterId, name: first?.name || s.name });
}

function inRoom(p, r) {
  const x = Math.round(p.x), y = Math.round(p.y);
  return !!r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

// Staff in the premises, not on a break, whose role's equipment is owned
// and working.
export function staffOnShift(id, room = getPremisesRoom(id)) {
  const def = foodDef(id);
  if (!def || !room || room.constructionProgress < 1) return [];
  const owned = workingFittings(id);
  const needs = (k) => getCatalogEntry(id)?.employees?.find(e => e.role === k)?.needs || [];
  return foodStaff(id).filter(a => def.staff[a.roleKey] && a.state !== 'break' && inRoom(a, room)
    && needs(a.roleKey).every(e => owned.includes(e)));
}

// Cooks in the kitchen and not on a break.
export function cooksOnShift(id, room = getPremisesRoom(id)) {
  const def = foodDef(id);
  return staffOnShift(id, room).filter(a => def.staff[a.roleKey].cooks);
}

// Who takes orders and money: the cashiers and hosts on shift, else the cooks.
export function orderTakers(id, room = getPremisesRoom(id)) {
  const def = foodDef(id);
  const on = staffOnShift(id, room);
  const takers = on.filter(a => def.staff[a.roleKey].takesOrders);
  return takers.length ? takers : on.filter(a => def.staff[a.roleKey].cooks);
}

export function orderTaker(id, room = getPremisesRoom(id)) {
  return orderTakers(id, room)[0] || null;
}

// ─── Ingredients ───────────────────────────────────────────

// quiet: skip the per-order toast when the caller reports a batch itself.
export function orderIngredients(id, ingredientId, qty, { quiet = false } = {}) {
  const def = foodDef(id);
  const L = foodLedger(id);
  if (!def || !L) return { ok: false, reason: 'unknown_ingredient' };
  const onOrder = pendingUnits(G.empire?.procurement, id, ingredientId);
  const r = onOrder > 0 && qty > freeIngredientSpace(def, L, id, ingredientId)
    ? { ok: false, reason: 'storeroom_full' }
    : withWallet(w => buyIngredients(def, L, w, ingredientId, qty));
  const g = def.ingredients.find(x => x.id === ingredientId);
  if (r.ok) requestSave('stock_order');
  if (quiet) return r;
  if (r.ok) showToast(fill(def.strings.orderOk, { qty, name: g.name, amount: formatMoney(fromCents(r.costCents), { cents: true }) }));
  else showToast(`❌ ${def.strings.reasons[r.reason] || r.reason}`);
  return r;
}

// Storeroom space not already taken by a delivery on its way.
function freeIngredientSpace(def, L, id, ingredientId) {
  return Math.max(0, ingredientSpace(def, L, ingredientId) - pendingUnits(G.empire?.procurement, id, ingredientId));
}

// Default order size: the reorder quantity, trimmed to storeroom space and cash.
export function suggestedIngredientOrder(id, ingredientId) {
  const def = foodDef(id);
  const L = foodLedger(id);
  const g = def?.ingredients.find(x => x.id === ingredientId);
  if (!g || !L) return 0;
  return Math.min(freeIngredientSpace(def, L, id, ingredientId),
    affordableIngredientQty(def, L, { cents: toCents(G.money) }, ingredientId, g.reorderQty));
}

export function ingredientLimits(id, ingredientId) {
  const def = foodDef(id);
  const L = foodLedger(id);
  const g = def?.ingredients.find(x => x.id === ingredientId);
  if (!g || !L) return { space: 0, maxQty: 0, unitCents: 0 };
  const space = freeIngredientSpace(def, L, id, ingredientId);
  const maxQty = space > 0 ? affordableIngredientQty(def, L, { cents: toCents(G.money) }, ingredientId, space) : 0;
  return { space, maxQty, unitCents: toCents(g.unitCost) };
}

// Orders the suggested amount of every ingredient that is low or out.
export function restockLowIngredients(id) {
  const def = foodDef(id);
  const L = foodLedger(id);
  if (!def || !L) return { ok: false, count: 0, costCents: 0 };
  let count = 0, costCents = 0;
  for (const gid of lowIngredients(def, L)) {
    const qty = suggestedIngredientOrder(id, gid);
    if (qty <= 0) continue;
    const r = orderIngredients(id, gid, qty, { quiet: true });
    if (r.ok) { count++; costCents += r.costCents; }
  }
  return { ok: count > 0, count, costCents };
}

// ─── Menu ──────────────────────────────────────────────────

export function ordersFor(id) {
  return G.orders.filter(o => o.businessId === id);
}

// Per menu item: the equipment it still needs, and how many the free stock can make.
export function menuAvailability(id) {
  const def = foodDef(id);
  const L = foodLedger(id);
  if (!def || !L) return [];
  const owned = ownedFittings(id);
  const broken = brokenEquipment(id);
  const reserved = reservedUnits(def, ordersFor(id));
  return def.menu.map(m => {
    const missingEquipment = (m.needs || []).filter(e => !owned.includes(e));
    const brokenNeeds = (m.needs || []).filter(e => broken.includes(e));
    const onMenu = missingEquipment.length === 0 && brokenNeeds.length === 0;
    const portions = portionsLeft(def, L, m.id, reserved);
    return { item: m, missingEquipment, brokenEquipment: brokenNeeds, onMenu, portions, available: onMenu && portions > 0 };
  });
}

// ─── Orders ────────────────────────────────────────────────

export function takeOrder(id, customerId, items) {
  const def = foodDef(id);
  const L = foodLedger(id);
  const order = {
    id: newTxId(L),
    businessId: id,
    customerId,
    items,
    state: 'queued',
    prepLeft: items.reduce((t, it) => t + (menuItem(def, it.id)?.prepTicks || 0) * it.qty, 0),
    cogsCents: 0,
    totalCents: orderTotalCents(def, items, L),
  };
  G.orders.push(order);
  return order;
}

// The customer collects and pays. Revenue goes to the cash and the day's takings.
export function collectOrder(order, v) {
  const def = foodDef(order.businessId);
  const L = foodLedger(order.businessId);
  if (!def || !L) return { ok: false, reason: 'unknown' };
  const r = withWallet(w => sellOrder(def, L, w, order.id, order));
  if (!r.ok) return r;
  // A server on shift at the self-service pass adds a dine-in tip.
  const tipMult = staffOnShift(order.businessId).reduce((t, a) => t + (def.staff[a.roleKey]?.dineTipMult || 0), 0);
  const tipCents = tipMult ? Math.round(r.revenueCents * tipMult) : 0;
  if (tipCents) {
    G.money = fromCents(toCents(G.money) + tipCents);
    L.today.revenueCents += tipCents;
    L.lifetime.revenueCents += tipCents;
  }
  const rands = fromCents(r.revenueCents + tipCents);
  G.totalRevenue += rands;
  G.dayRevenueAcc += rands;
  const fair = saleReputationFactor(order.items, (itemId) => menuItem(def, itemId), L);
  G.reputation = Math.max(0, Math.min(100, G.reputation + def.customers.saleReputation * fair));
  L.customerStats.served++;
  const s = toScreen(v.x, v.y);
  const p = createParticle(s.x, s.y, 'money');
  p.text = `+${formatMoney(rands, { cents: true })}`;
  G.particles.push(p);
  requestSave('sale');
  return r;
}

// A customer gave up: food already cooking or cooked for them is wasted.
export function cancelOrder(order) {
  const L = foodLedger(order.businessId);
  if (!L) return 0;
  if (order.state === 'cooking' || order.state === 'ready') return wasteOrder(L, order);
  if (order.state === 'queued' || order.state === 'failed') order.state = 'cancelled';
  return 0;
}

export function loseSale(id, reason) {
  const def = foodDef(id);
  const L = foodLedger(id);
  if (!def || !L) return;
  recordLostSale(L);
  if (L.customerStats?.lost && reason in L.customerStats.lost) L.customerStats.lost[reason]++;
  countLostReason(L, reason);
  G.reputation = Math.max(0, G.reputation - def.customers.lostSaleReputation);
}

// ─── Per tick ──────────────────────────────────────────────

// A seated service is worked on only once its customer is in the chair
// (food-customer.js sets order.seated); premises without chairs do not wait.
function seatedFor(def, room, o) {
  return !def.kitchen.seated || !room?.seatPositions?.length || !!o.seated;
}

// Each cook on shift works slotsPerCook orders at a time, oldest first; a
// kitchen assistant works one order made only of what they make (chips,
// drinks). A prep assistant on shift speeds every cook up.
function tickKitchen(id, def, L, room, dt) {
  const on = staffOnShift(id, room);
  const roleOf = (a) => def.staff[a.roleKey];
  const cooks = on.filter(a => roleOf(a).cooks);
  const hands = on.filter(a => roleOf(a).makes);
  const speed = def.kitchen.cookSpeed * (1 + on.reduce((t, a) => t + (roleOf(a).prepSpeed || 0), 0));
  const slots = { cook: cooks.length * (def.kitchen.slotsPerCook || 1), hand: hands.length };
  const handMakes = new Set(hands.flatMap(a => roleOf(a).makes));
  const handCan = (o) => o.items.every(it => handMakes.has(it.id));
  const orders = ordersFor(id);
  const ready = (o) => {
    o.state = 'ready';
    const by = (o.by === 'hand' ? hands : cooks)[0];
    if (by) by.say(pick(o.by === 'hand' && def.strings.handReady || def.strings.cookReady), 90);
  };
  for (const o of orders) {
    if (o.state !== 'cooking') continue;
    const by = o.by === 'hand' ? 'hand' : 'cook';
    if (slots[by] <= 0) continue;
    slots[by]--;
    if (!seatedFor(def, room, o)) continue;
    const worker = (by === 'hand' ? hands : cooks)[0];
    const cookSlow = worker?.unpaidDays > 0 ? unpaidSlowFactor(worker.unpaidDays) : 1;
    o.prepLeft -= dt * speed / (cookingSlow(id, def, o.items) * cookSlow);
    if (o.prepLeft <= 0) ready(o);
  }
  // In a seated kitchen a barber starts only on someone already in a chair:
  // one who took a customer still looking for a chair would stand idle while
  // the chairs fill with customers no one is working on.
  const queue = orders.filter(o => seatedFor(def, room, o));
  for (const o of queue) {
    if (o.state !== 'queued') continue;
    const by = slots.hand > 0 && handCan(o) ? 'hand' : slots.cook > 0 ? 'cook' : null;
    if (!by) continue;
    if (!startCooking(def, L, o).ok) { o.state = 'failed'; continue; }
    o.by = by;
    slots[by]--;
    G.uiDirty = true;
    if (o.prepLeft <= 0) ready(o);
  }
  // Posted staff show as working while they have something to do.
  const kitchenBusy = orders.some(o => o.state === 'cooking' || o.state === 'queued');
  const handBusy = orders.some(o => o.by === 'hand' && o.state === 'cooking');
  const serving = G.visitors.some(v => v.businessId === id && (v.state === 'ordering' || v.state === 'collecting'));
  for (const a of foodStaff(id)) {
    const r = roleOf(a) || {};
    a.busy = on.includes(a) && ((r.cooks || r.prepSpeed > 0) ? kitchenBusy : r.makes ? handBusy : r.takesOrders ? serving : false);
  }
  if (isOperational(id)) countKitchenWork(id, def, L, on, orders, dt);
}

// Staff time while open: the share of cooking slots, hand slots or order
// windows in use, so two cooks sharing one order are each half busy.
function countKitchenWork(id, def, L, on, orders, dt) {
  const roleOf = (a) => def.staff[a.roleKey] || {};
  const share = (n, of) => (of > 0 ? Math.min(1, n / of) : 0);
  const cookSlots = on.filter(a => roleOf(a).cooks).length * (def.kitchen.slotsPerCook || 1);
  const handSlots = on.filter(a => roleOf(a).makes).length;
  const takers = on.filter(a => roleOf(a).takesOrders).length;
  let cooking = 0, handCooking = 0;
  for (const o of orders) {
    if (o.state !== 'cooking') continue;
    if (o.by === 'hand') handCooking++;
    else cooking++;
  }
  const serving = G.visitors.filter(v => v.businessId === id && (v.state === 'ordering' || v.state === 'collecting')).length;
  for (const a of foodStaff(id)) {
    const r = roleOf(a);
    let busy = 0;
    if (on.includes(a)) {
      if (r.cooks) busy = share(cooking, cookSlots);
      else if (r.makes) busy = share(handCooking, handSlots);
      else if (r.prepSpeed > 0) busy = share(cooking + handCooking, cookSlots + handSlots);
      else if (r.takesOrders) busy = share(serving, takers);
    }
    countWork(L, a.roleKey, dt, busy);
  }
}

function tickWarnings(def, L) {
  for (const g of def.ingredients) {
    const st = ingredientStatus(def, L, g.id);
    const s = L.ingredients[g.id];
    const level = st === 'out' || st === 'low' ? st : '';
    if (!level) { s.warned = ''; continue; }
    if (s.warned !== level) {
      s.warned = level;
      showToast(fill(level === 'out' ? def.strings.outOfStock : def.strings.lowStock, { name: g.name }));
    }
  }
}

// Arrivals per tick: perDay at the reference reputation, over a day,
// moved by the kitchen's price level (pricing.js).
export function foodArrivalChance(def, reputation = G.reputation, ledger = null) {
  const c = def.customers;
  const repFactor = Math.max(0.4, Math.min(1.6, (reputation || 0) / c.reputationRef));
  return c.perDay * repFactor * trafficFactor(def, ledger) / ECONOMY.day_ticks;
}

function tickArrivals(id, def, L, room, dt) {
  if (!room || room.constructionProgress < 1) return;
  if (L.demand) L.demand.ticks += dt;
  let mine = 0;
  for (const v of G.visitors) if (v.businessId === id && v.state !== 'gone') mine++;
  if (mine >= def.customers.maxVisitors) return;
  if (Math.random() >= foodArrivalChance(def, G.reputation, L) * dt) return;
  if (spawnFoodCustomer(id, def, room)) {
    L.customerStats.arrived++;
    if (L.demand) L.demand.arrivals++;
  }
}

const DONE = new Set(['collected', 'wasted', 'cancelled']);

export function tickFood(dt) {
  if (!G.ledgers) return;
  for (const id of foodBusinessIds()) {
    const def = foodDef(id);
    const L = foodLedger(id);
    const room = getPremisesRoom(id);
    tickKitchen(id, def, L, room, dt);
    if (!isOperational(id)) continue;
    for (const g of def.ingredients) {
      const s = L.ingredients[g.id];
      if (s?.store > 0) countInStock(s, s.usedTotal, dt);
    }
    tickWarnings(def, L);
    tickArrivals(id, def, L, room, dt);
  }
  if (!G.orders.length) return;
  const live = new Set(G.visitors.map(v => v.id));
  G.orders = G.orders.filter(o => {
    if (DONE.has(o.state)) return false;
    if (live.has(o.customerId)) return true;
    cancelOrder(o);
    return false;
  });
}

// ─── Day close ─────────────────────────────────────────────

// Closes every food business's day with its own costs (finance.js lines,
// worked out once by the caller so the charge and the books match).
// Returns rands.
export function closeFoodDays(costLines = allCostLines(), day = G.day - 1) {
  let cogsCents = 0, expensesCents = 0;
  for (const id of foodBusinessIds()) {
    const L = foodLedger(id);
    const def = foodDef(id);
    if (def) spoilFoodLedger(def, L);
    const closed = closeFoodDay(L, costLines[id] || businessCostLines(id), { day, keep: FINANCE.historyDays });
    if (L.stats && isOperational(id)) {
      L.stats.daysClosed++;
      if (closed.netCents > 0) L.stats.profitableDays++;
    }
    cogsCents += closed.cogsCents;
    expensesCents += closed.expensesCents;
  }
  return { cogs: fromCents(cogsCents), expenses: fromCents(expensesCents) };
}

// ─── Dashboard ─────────────────────────────────────────────

export function getFoodDashboard(id) {
  const def = foodDef(id);
  const L = foodLedger(id);
  if (!def || !L) return null;
  const t = L.today;
  const grossCents = t.revenueCents - t.cogsCents;
  const costs = todayCostLines(id);
  const expensesCents = costTotalCents(costs);
  const dueCents = expensesCents - costs.maintenanceCents;
  const queue = { queued: 0, cooking: 0, ready: 0 };
  for (const o of ordersFor(id)) if (o.state in queue) queue[o.state]++;
  return {
    def,
    ledger: L,
    cashCents: toCents(G.money),
    stockCents: ingredientValueCents(def, L),
    today: { ...t, grossCents, costs, expensesCents, dueCents, netCents: grossCents - expensesCents },
    yesterday: L.yesterday,
    low: lowIngredients(def, L),
    ingredients: def.ingredients.map(g => ({
      def: g,
      state: L.ingredients[g.id],
      status: ingredientStatus(def, L, g.id),
      suggested: suggestedIngredientOrder(id, g.id),
    })),
    menu: menuAvailability(id),
    queue,
    cooksOnShift: cooksOnShift(id).length,
    staff: foodStaff(id).length,
    customerStats: L.customerStats,
  };
}
