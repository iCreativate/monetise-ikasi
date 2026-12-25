// ═══════════════════════════════════════════════════════════════
// Business layer — connects the inventory ledger to the game
// ═══════════════════════════════════════════════════════════════
// Owns G.business (plain data). The ledger maths lives in
// inventory.js; this module creates the ledger when a business is bought,
// hires its staff, and handles customers, staff restocking, warnings and
// the end-of-day close. Buying and opening are in ownership.js.

import { G } from './game.js';
import { ECONOMY, CURRENCY_SYMBOL } from './config.js';
import { SPAZA_BUSINESS, FINANCE, WORKFORCE } from './business-config.js';
import {
  toCents, fromCents, createLedger, emptyCosts, purchaseStock, affordableQty, restockAll,
  restockShelf, neediestShelf, newTxId, sellBasket, recordLostSale, countLostReason, countWork, countInStock, closeDay,
  inventoryValueCents, stockStatus, lowStockProducts, storeroomSpace,
} from './inventory.js';
import { Agent } from './agent.js';
import { toScreen } from './engine.js';
import { showToast } from './ui/toast.js';
import { GAME_UI } from './ui-config.js';
import { formatMoney } from './format.js';
import { createParticle } from './simulation.js';
import { todayCostLines, costTotalCents } from './finance.js';
import { brokenEquipment, slowFor } from './equipment.js';
import { spoilLedger } from './spoilage.js';
import { unpaidSlowFactor } from './payroll.js';
import { staffOf } from './empire.js';
import { trafficFactor, saleReputationFactor, priceCents } from './pricing.js';
import { characterLibrary } from './character-anim.js';
import { requestSave } from './save-events.js';
import { pendingUnits } from './procurement-rules.js';
import { TOWNSHIP_WORLD } from './world-config.js';
import { resolveBusinessDef, isOperational } from './empire.js';
import {
  pickCustomerProfile, rollBudgetCents, chooseWants, fillBasket, decideAtShelf, trimToShelf, basketTotalCents,
} from './customer.js';

export { SPAZA_BUSINESS };

// True for a township business run, even before anything is owned: the
// office simulation (client projects, office events, walk-ins) stays off.
export function isBusinessActive() {
  return !!G.businessRun || !!G.business || Object.keys(G.ledgers || {}).length > 0;
}

// Only an open business has customers, sales and stock warnings.
export function isBusinessOperational() {
  return !!G.business && isOperational(G.business.businessId);
}

// Includes the business's owned facility upgrades (empire.js).
export function getBusinessDef() {
  return G.business ? resolveBusinessDef(G.business.businessId) : null;
}

// The definition customers buy from: products whose equipment is broken
// (a drinks fridge) are off sale until it is serviced. Stock, ordering
// and the books keep using getBusinessDef().
const sellable = { def: null, key: '', out: null };
export function tradingDef() {
  const def = getBusinessDef();
  if (!def) return null;
  const broken = brokenEquipment(G.business.businessId);
  if (!broken.length) return def;
  const key = broken.join(',');
  if (sellable.def !== def || sellable.key !== key) {
    sellable.def = def;
    sellable.key = key;
    sellable.out = { ...def, products: def.products.filter(p => !(p.needs || []).some(e => broken.includes(e))) };
  }
  return sellable.out;
}

// The shop's staff role settings for an agent (business-config staff).
export function spazaRole(a) {
  return getBusinessDef()?.staff?.[a.roleKey] || null;
}

// On shift: at work, not in a meeting or on a break, and not exhausted.
function onShift(a) {
  return !a.inMeeting && a.state !== 'break' && a.energy > 0.1;
}

// How much slower the counter works with worn shelving/till or unpaid
// staff; a supervisor on shift speeds every line up.
// server: the agent serving this customer (a cashier is quicker).
export function shopServiceSlow(server = null) {
  if (!G.business) return 1;
  let slow = slowFor(G.business.businessId, 'service');
  let boost = 1;
  for (const a of staffOf(G.business.businessId)) {
    if (a.unpaidDays > 0) slow = Math.max(slow, unpaidSlowFactor(a.unpaidDays));
    const m = spazaRole(a)?.staffSpeedMult;
    if (m && onShift(a)) boost = Math.min(boost, m);
  }
  return slow * boost * (server ? spazaRole(server)?.linePauseMult || 1 : 1);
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

// ─── Setting up ────────────────────────────────────────────

// A newly bought business: empty shelves, empty storeroom, no staff.
export function createBusinessLedger(def) {
  G.business = createLedger(def);
  G.business.openingStockCents = 0;
  G.business.customerStats = emptyCustomerStats();
  Object.assign(G.business, emptyBusinessExtras());
  G.uiDirty = true;
  return G.business;
}

// Day stats feed achievements; demand counts live play only, so idle
// income is based on what the shop attracted while the player was there.
// expensesCents is every day-close expense since purchase and costs the
// same by line (finance.js); history holds the last closed days.
export function emptyBusinessExtras() {
  return {
    stats: { daysClosed: 0, profitableDays: 0, expensesCents: 0, costs: emptyCosts() },
    demand: { ticks: 0, arrivals: 0 },
    history: [],
  };
}

export function hasStaffRole(roleKey) {
  return G.agents.some(a => a.roleKey === roleKey);
}

// Hires one person in a staff role (def.staff[roleKey]) for business id;
// they walk in from the spawn tile, or take their fixed post.
// who: { characterId, name } from business-registry.js nextHire.
export function hireRoleStaff(id, def, roleKey, spawn, who) {
  const s = def.staff[roleKey];
  return spawnStaff({
    roleKey, name: who.name, salary: s.dailyWage, characterId: who.characterId,
    stationRoom: s.stationRoom, station: s.station, businessId: id, hiredDay: G.day,
  }, spawn);
}

// businessId: the business they work for (their wages and station).
export function spawnStaff(s, spawn) {
  const agent = new Agent(s.roleKey, spawn.x, spawn.y, {
    name: s.name, salary: s.salary, mood: s.mood, energy: s.energy, skill: s.skill,
  });
  if (s.characterId) agent.characterId = s.characterId;
  if (s.stationRoom) agent.stationRoom = s.stationRoom;
  if (s.station) agent.station = s.station;
  if (s.businessId) agent.businessId = s.businessId;
  agent.hiredDay = Number.isInteger(s.hiredDay) ? s.hiredDay : null;
  if (s.unpaidDays) agent.unpaidDays = s.unpaidDays;
  G.agents.push(agent);
  if (agent.stationRoom) agent.returnToStation();
  return agent;
}

// Takes someone off the staff (dismissed, or quit). A customer they were
// on their way to waits for someone else; their wages stop with them.
export function removeStaff(agent) {
  agent._servingVisitor = null;
  G.agents = G.agents.filter(a => a !== agent);
  if (G.selectedAgent === agent) G.selectedAgent = null;
  G.uiDirty = true;
}

// Continues a saved game's businesses: the spaza ledger, if bought (the
// other ledgers are already in G.ledgers; all checked by save-format.js),
// and the saved staff. No opening stock.
// spawn: a tile, or a function giving each saved staff member's tile.
// station(s): their fixed post key, which comes from the role and is not saved.
export function restoreBusiness(ledger, staff, spawn, station = () => null) {
  G.business = ledger || null;
  for (const s of staff) spawnStaff({ ...s, station: station(s) }, typeof spawn === 'function' ? spawn(s) : spawn);
  G.uiDirty = true;
}

// Plain-data snapshot of the staff (the owner is recreated on load).
export function staffSnapshot() {
  return G.agents.filter(a => a.roleKey !== 'ceo').map(a => ({
    roleKey: a.roleKey,
    name: a.name,
    characterId: a.characterId || null,
    stationRoom: a.stationRoom || null,
    businessId: a.businessId || null,
    salary: a.salary,
    mood: a.mood,
    energy: a.energy,
    skill: a.skill,
    unpaidDays: a.unpaidDays || 0,
    hiredDay: Number.isInteger(a.hiredDay) ? a.hiredDay : null,
  }));
}

// ─── Player actions ────────────────────────────────────────

// quiet: skip the per-order toast when the caller reports a batch itself.
export function orderProduct(productId, qty, { quiet = false } = {}) {
  const def = getBusinessDef();
  if (!def) return { ok: false, reason: 'unknown_product' };
  const onOrder = pendingUnits(G.empire?.procurement, G.business.businessId, productId);
  const r = onOrder > 0 && qty > freeSpace(def, productId)
    ? { ok: false, reason: 'storeroom_full' }
    : withWallet(w => purchaseStock(def, G.business, w, productId, qty));
  const p = def.products.find(x => x.id === productId);
  if (r.ok) requestSave('stock_order');
  if (quiet) return r;
  if (r.ok) {
    showToast(fill(def.strings.orderOk, { qty, name: p.name, amount: formatCents(r.costCents) }));
  } else {
    showToast(`❌ ${def.strings.reasons[r.reason] || r.reason}`);
  }
  return r;
}

// Storeroom space not already taken by a delivery on its way.
function freeSpace(def, productId) {
  return Math.max(0, storeroomSpace(def, G.business, productId) - pendingUnits(G.empire?.procurement, G.business.businessId, productId));
}

// Default order size: the reorder quantity, trimmed to storeroom space and cash.
export function suggestedOrder(productId) {
  const def = getBusinessDef();
  const p = def?.products.find(x => x.id === productId);
  if (!p) return 0;
  return Math.min(freeSpace(def, productId), affordableQty(def, G.business, { cents: toCents(G.money) }, productId, p.reorderQty));
}

// How many units of a product can be bought right now, and why not more.
export function orderLimits(productId) {
  const def = getBusinessDef();
  const p = def?.products.find(x => x.id === productId);
  if (!p) return { space: 0, maxQty: 0, unitCents: 0 };
  const space = freeSpace(def, productId);
  const maxQty = space > 0 ? affordableQty(def, G.business, { cents: toCents(G.money) }, productId, space) : 0;
  return { space, maxQty, unitCents: toCents(p.wholesale) };
}

export function restockShelvesNow() {
  const def = getBusinessDef();
  if (!def) return 0;
  const units = restockAll(def, G.business);
  showToast(units > 0 ? fill(def.strings.restocked, { units }) : def.strings.nothingToRestock);
  G.uiDirty = true;
  return units;
}

export function isAutoRestockOn() {
  return !!G.business?.autoRestock;
}

export function setAutoRestock(on) {
  if (!G.business) return false;
  G.business.autoRestock = !!on;
  if (G.business.autoRestock) {
    const def = getBusinessDef();
    if (def) restockAll(def, G.business);
  }
  G.uiDirty = true;
  requestSave('auto_restock');
  return G.business.autoRestock;
}

// ─── Customers ─────────────────────────────────────────────

// Customers inside the shop at once: browsing plus at the counter.
export function roomVisitorCapacity(room) {
  const def = getBusinessDef();
  if (!def || room.typeKey !== def.customers.counterRoom) return 1;
  const spots = counterSpots(room).length + (room.browsePositions?.length || 0);
  return Math.max(1, Math.min(def.customers.maxInside, spots || 1));
}

// Where customers stand to pay.
export function counterSpots(room) {
  const def = getBusinessDef();
  const spots = room.customerPositions || [];
  return def ? spots.slice(0, def.customers.counterCapacity) : spots;
}

// Arrivals per tick; service speed at the counter caps actual sales.
export function customerArrivalChance() {
  const def = getBusinessDef();
  const c = def.customers;
  const repFactor = Math.max(0.2, G.reputation / c.reputationRef);
  return (c.perDay / ECONOMY.day_ticks) * repFactor * trafficFactor(def, G.business);
}

function emptyCustomerStats() {
  return { arrived: 0, paid: 0, lost: { nothing: 0, too_dear: 0, just_looking: 0, walk_out: 0, impatient: 0 } };
}

// Street tiles customers come from and go to, or null to use the lobby door.
// entries: a business's own list; defaults to the spaza's.
export function pickCustomerEntry(entries = TOWNSHIP_WORLD.plan.customerEntries) {
  if (!TOWNSHIP_WORLD.enabled) return null;
  if (!entries || entries.length === 0) return null;
  let total = 0;
  for (const e of entries) total += e.weight || 1;
  let r = Math.random() * total;
  for (const e of entries) {
    r -= e.weight || 1;
    if (r < 0) return e;
  }
  return entries[entries.length - 1];
}

// A customer must be able to walk in their own art. Until the character data
// has loaded (or if it fails) everyone falls back to the procedural figure.
function canWalk(id) {
  return !characterLibrary.ready || !!characterLibrary.info(id)?.states?.walk;
}

// Gives a new visitor an identity and a shopping plan. False when every
// roster character is already on the map.
export function prepareCustomer(v) {
  const def = getBusinessDef();
  if (!def) return false;
  const active = new Map();
  for (const o of G.visitors) {
    if (o.state !== 'gone' && o.characterId) active.set(o.characterId, (active.get(o.characterId) || 0) + 1);
  }
  const c = def.customers;
  const profile = pickCustomerProfile(c.roster, active, Math.random, canWalk, c.maxSameCharacter || 1);
  if (!profile) return false;
  v.characterId = profile.characterId;
  v.budgetCents = rollBudgetCents(profile);
  v.wants = chooseWants(def, profile);
  v.basket = null;
  v.paid = false;
  v.leftReason = null;
  v.patienceDrain = 1 / (c.patienceTicks * (profile.patience || 1));
  v.speed *= def.customers.walkSpeedMult * (profile.speed || 1);
  if (G.business.customerStats) G.business.customerStats.arrived++;
  if (G.business.demand) G.business.demand.arrivals++;
  return true;
}

// The display holding the first thing on the customer's list.
export function customerDisplayType(v) {
  const def = getBusinessDef();
  const first = v.wants?.[0];
  return first ? def?.products.find(p => p.id === first.id)?.display || null : null;
}

export function customerBrowseTicks() {
  const [min, max] = getBusinessDef().customers.browseTicks;
  return min + Math.random() * (max - min);
}

// "2 × bread, milk and sugar". withQty false for "no bread and milk today".
function describeItems(def, items, withQty = true) {
  const names = items.map(it => {
    const p = def.products.find(x => x.id === it.id);
    const name = p.spoken || p.name.toLowerCase();
    return withQty && it.qty > 1 ? `${it.qty} × ${name}` : name;
  });
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
}

// Decision at the shelf: { buy: true } or { buy: false, speech }.
export function customerShelfDecision(v) {
  const def = getBusinessDef();
  if (!def) return { buy: false, speech: null };
  const r = decideAtShelf(tradingDef(), G.business, v.wants, v.budgetCents);
  v.basket = r.basket;
  if (r.buy) return { buy: true };
  v.leftReason = r.reason;
  v.satisfaction = Math.min(v.satisfaction, 0.3);
  const missing = r.reason === 'walk_out' ? v.wants.filter(w => r.outOfStock.includes(w.id)) : v.wants;
  // Two items is enough for a speech bubble.
  const speech = fill(pick(def.strings.shelfLeave[r.reason]), { items: describeItems(def, missing.slice(0, 2), false) });
  return { buy: false, speech };
}

export function customerDialogue(v) {
  const def = getBusinessDef();
  if (!def) return null;
  const s = def.strings;
  const slow = shopServiceSlow(v.assignedAgent);
  const pause = def.customers.linePauses.map(t => t * slow);
  // Customers who could not reach a shelf decide at the counter, within budget.
  if (!v.basket) v.basket = fillBasket(tradingDef(), G.business, v.wants, v.budgetCents).basket;
  v.basket = trimToShelf(G.business, v.basket);

  if (v.basket.length === 0) {
    v.leftReason = 'nothing';
    v.satisfaction = Math.min(v.satisfaction, 0.3);
    return [
      ['visitor', fill(pick(s.customerNothing), { items: describeItems(def, v.wants) }), pause[0]],
      ['agent', pick(s.assistantSoldOut), pause[1]],
      ['visitor', pick(s.customerLeavesEmpty), pause[2]],
    ];
  }
  return [
    ['visitor', fill(pick(s.customerAsk), { items: describeItems(def, v.basket) }), pause[0]],
    ['agent', fill(pick(s.assistantTotal), { total: formatCents(basketTotalCents(def, v.basket, G.business)) }), pause[1]],
    ['visitor', pick(s.customerPays), pause[2]],
  ];
}

// Called once when the counter conversation finishes.
export function checkoutCustomer(v) {
  const def = getBusinessDef();
  if (!def || v.paid || !v.basket || v.basket.length === 0) return null;
  // Closed while the customer was inside: no sale.
  if (!isBusinessOperational()) { v.leftReason = 'closed'; return null; }
  // Stock can change while the customer talks; the ledger rejects anything the shelf cannot cover.
  // Equipment can break too (no cold drinks without the fridge).
  const onSale = tradingDef().products;
  v.basket = trimToShelf(G.business, v.basket).filter(it => onSale.some(p => p.id === it.id));
  if (v.basket.length === 0) { v.leftReason = 'nothing'; return null; }
  if (!v.txId) v.txId = newTxId(G.business);
  const r = withWallet(w => sellBasket(def, G.business, w, v.txId, v.basket));
  if (!r.ok) {
    v.satisfaction = Math.min(v.satisfaction, 0.3);
    return r;
  }
  v.paid = true;
  v.satisfaction = Math.max(v.satisfaction, 0.7);
  if (G.business.customerStats) G.business.customerStats.paid++;
  const rands = fromCents(r.revenueCents);
  G.totalRevenue += rands;
  G.dayRevenueAcc += rands;
  G.visitorStats.dailyPurchases++;
  G.visitorStats.dailyPurchaseRevenue += rands;
  const missed = v.wants.length > v.basket.length;
  const gain = def.customers.saleReputation * saleReputationFactor(v.basket, (id) => def.products.find(p => p.id === id), G.business);
  G.reputation = Math.max(0, Math.min(100, G.reputation + (missed ? Math.min(0, gain) : gain)));

  const sc = toScreen(v.x, v.y);
  for (let i = 0; i < 4; i++) {
    const p = createParticle(sc.x, sc.y, 'money');
    p.text = i === 0 ? `+${formatCents(r.revenueCents)}` : `+${CURRENCY_SYMBOL}`;
    G.particles.push(p);
  }
  return r;
}

// Visitor has left the map.
export function finishCustomerVisit(v) {
  const def = getBusinessDef();
  if (!def || v.paid || v.leftReason === 'closed') return;
  recordLostSale(G.business);
  const reason = v.leftReason || 'impatient';
  const stats = G.business.customerStats;
  if (stats && reason in stats.lost) stats.lost[reason]++;
  countLostReason(G.business, reason);
  // Only an empty shelf is the shop's fault in the customer's eyes.
  if (reason === 'nothing') {
    G.reputation = Math.max(0, G.reputation - def.customers.lostSaleReputation);
  }
}

export function customerLeaveSpeech(v, happy) {
  const def = getBusinessDef();
  if (!def) return null;
  if (v.paid) return pick(def.strings.customerPaid);
  if (v.leftReason) return null;   // already said why at the shelf or counter
  return happy ? null : pick(def.strings.customerImpatient);
}

// ─── Per-tick upkeep ───────────────────────────────────────

let restockTimer = 0;

export function tickBusiness(dt) {
  const def = getBusinessDef();
  if (!def) return;
  const open = isBusinessOperational();

  if (open && G.business.demand) G.business.demand.ticks += dt;
  restockTimer += dt;
  if (restockTimer >= def.restock.intervalTicks) {
    restockTimer = 0;
    if (G.business.autoRestock) {
      if (restockAll(def, G.business) > 0) G.uiDirty = true;
    } else {
      // Restocking is abstracted as small top-ups between customers, so a busy
      // counter still gets its shelves filled. Each restocker on shift tops up
      // one shelf.
      for (const a of staffOf(G.business.businessId)) {
        const role = def.staff?.[a.roleKey];
        if (!role?.restocks || !onShift(a)) continue;
        const id = neediestShelf(def, G.business);
        if (!id) break;
        const moved = restockShelf(def, G.business, id, role.restockUnits || def.restock.unitsPerAction);
        if (moved > 0) {
          G.uiDirty = true;
          a.workLeft = (a.workLeft || 0) + moved * WORKFORCE.utilisation.restockTicksPerUnit;
        }
      }
    }
  }

  // Staff time while open: busy serving a customer or moving stock.
  if (open) {
    for (const p of def.products) {
      const s = G.business.products[p.id];
      if (s && s.shelf + s.store > 0) countInStock(s, s.soldTotal, dt);
    }
    for (const a of staffOf(G.business.businessId)) {
      const stocking = a.workLeft > 0;
      if (stocking) a.workLeft = Math.max(0, a.workLeft - dt);
      countWork(G.business, a.roleKey, dt, a._servingVisitor || stocking ? 1 : 0);
    }
  }

  // Empty shelves are expected while setting up; warn only once trading.
  if (!open) return;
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

// costs: the shop's operating costs by line (finance.js). Returns the day's
// COGS in rands so the day cycle can report net profit.
export function closeBusinessDay(costs, dayNumber = G.day - 1) {
  if (!G.business) return 0;
  const def = getBusinessDef();
  if (def) {
    const spoiled = spoilLedger(def, G.business);
    if (spoiled.units > 0) {
      showToast(fill(GAME_UI.strings.business.spoiledToast, {
        units: spoiled.units, amount: formatCents(spoiled.costCents), business: def.name,
      }), { kind: 'warning' });
    }
  }
  const day = closeDay(G.business, costs, { day: dayNumber, keep: FINANCE.historyDays });
  const stats = G.business.stats;
  // Trading-day achievements count only days the business was open.
  if (stats && isBusinessOperational()) {
    stats.daysClosed++;
    if (day.netCents > 0) stats.profitableDays++;
  }
  requestSave('day_close');
  return fromCents(day.cogsCents);
}

// ─── Dashboard data ────────────────────────────────────────

export function getDashboard() {
  const def = getBusinessDef();
  if (!def) return null;
  const t = G.business.today;
  const grossCents = t.revenueCents - t.cogsCents;
  // Running costs are charged when the day closes.
  const costs = todayCostLines(G.business.businessId);
  const expensesCents = costTotalCents(costs);
  const dueCents = expensesCents - costs.maintenanceCents;
  return {
    def,
    cashCents: toCents(G.money),
    inventoryCents: inventoryValueCents(def, G.business),
    today: { ...t, grossCents, costs, expensesCents, dueCents, netCents: grossCents - expensesCents },
    yesterday: G.business.yesterday,
    lowStock: lowStockProducts(def, G.business),
    products: def.products.map(p => ({
      def: p,
      state: G.business.products[p.id],
      status: stockStatus(def, G.business, p.id),
      suggested: suggestedOrder(p.id),
      books: productBooks(p, G.business),
    })),
  };
}

// One product's money: price against what a unit actually cost (delivery
// fees included), and its lifetime sales, cost of sales and waste.
// lossPerSale: the price is at or below what the stock cost.
export function productBooks(p, ledger) {
  const s = ledger.products[p.id];
  const priceC = priceCents(p, ledger);
  const unitCostC = s?.avgCostCents || toCents(p.wholesale);
  const revenueCents = s?.revenueCents || 0;
  const cogsCents = s?.cogsCents || 0;
  return {
    priceCents: priceC,
    wholesaleCents: toCents(p.wholesale),
    unitCostCents: unitCostC,
    profitPerUnitCents: priceC - unitCostC,
    marginPct: priceC > 0 ? ((priceC - unitCostC) / priceC) * 100 : 0,
    lossPerSale: priceC <= unitCostC,
    boughtUnits: s?.boughtUnits || 0,
    soldUnits: s?.soldTotal || 0,
    held: (s?.shelf || 0) + (s?.store || 0),
    revenueCents,
    cogsCents,
    grossCents: revenueCents - cogsCents,
    wasteUnits: s?.wasteUnits || 0,
    wasteCents: s?.wasteCents || 0,
  };
}
