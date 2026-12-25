// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Business registry (pure rules over the catalogue)
// ═══════════════════════════════════════════════════════════════
// Catalogue lookups, upgrade resolution, unlock requirements, purchase
// and hiring checks. No game state, DOM or randomness: callers pass in
// the facts (money, revenue, level, what is owned), so everything here
// runs under Node (tools/business-catalog-test.mjs). empire.js connects
// these rules to G.

import { BUSINESS_CATALOG, SUPPORTED_UPGRADE_EFFECTS } from './business-catalog.js';
import { BUSINESSES } from './business-config.js';

const BY_ID = Object.fromEntries(BUSINESS_CATALOG.map(b => [b.id, b]));
const ORDERED = [...BUSINESS_CATALOG].sort((a, b) => a.order - b.order);

export function getCatalog() {
  return ORDERED;
}

export function getCatalogEntry(id) {
  return BY_ID[id] || null;
}

// Playable means a full business definition exists for the live engine.
export function isPlayable(entry) {
  return !!entry && entry.status === 'playable' && !!BUSINESSES[entry.playableDef];
}

export function getUpgrade(entry, upgradeId) {
  return entry?.upgrades?.find(u => u.id === upgradeId) || null;
}

// Business models whose sales are orders made by staff (kitchen.js, food.js):
// food cooks dishes from ingredients; service performs services with consumables.
export const ORDER_MODELS = ['food', 'service'];

export function isOrderModel(model) {
  return ORDER_MODELS.includes(model);
}

export function isUpgradeSupported(upgrade) {
  return Object.keys(upgrade.effects || {}).every(k => SUPPORTED_UPGRADE_EFFECTS.includes(k));
}

// ─── Upgrades ──────────────────────────────────────────────

// The live definition with owned upgrades applied, in catalogue order.
// The base definition is never modified.
export function applyUpgrades(baseDef, entry, upgradeIds) {
  const owned = (entry?.upgrades || []).filter(u => upgradeIds.includes(u.id));
  if (!baseDef || !owned.length) return baseDef;
  if (isOrderModel(baseDef.model)) return applyFoodUpgrades(baseDef, owned);
  if (!baseDef.products) return baseDef;
  const def = { ...baseDef, products: baseDef.products.map(p => ({ ...p })) };
  for (const u of owned) {
    const e = u.effects || {};
    for (const p of def.products) {
      if (e.storeCapMult) p.storeCap = Math.round(p.storeCap * e.storeCapMult);
      if (e.shelfCapMult?.[p.id]) p.shelfCap = Math.round(p.shelfCap * e.shelfCapMult[p.id]);
      if (e.demandMult?.[p.id]) p.demand = Math.min(1, p.demand * e.demandMult[p.id]);
    }
  }
  return def;
}

// A food or service business: prepSlots adds orders each cook works on
// at once; demandMult makes those menu items more popular with every
// customer; patienceMult lets customers wait longer; serviceSpeedMult
// makes every order quicker to make.
function applyFoodUpgrades(baseDef, owned) {
  const copy = (list) => (list || []).map(c => ({ ...c, likes: { ...c.likes } }));
  const def = {
    ...baseDef,
    kitchen: { ...baseDef.kitchen },
    customers: { ...baseDef.customers, roster: copy(baseDef.customers.roster), staticRoster: copy(baseDef.customers.staticRoster) },
  };
  for (const u of owned) {
    const e = u.effects || {};
    if (e.prepSlots) def.kitchen.slotsPerCook = (def.kitchen.slotsPerCook || 1) + e.prepSlots;
    if (e.patienceMult) def.customers.patienceTicks = Math.round(def.customers.patienceTicks * e.patienceMult);
    if (e.serviceSpeedMult) def.kitchen.cookSpeed = (def.kitchen.cookSpeed || 1) * e.serviceSpeedMult;
    for (const [id, m] of Object.entries(e.demandMult || {})) {
      for (const c of [...def.customers.roster, ...def.customers.staticRoster]) if (c.likes[id]) c.likes[id] *= m;
    }
  }
  return def;
}

export function upgradeUpkeepPerDay(entry, upgradeIds) {
  let total = 0;
  for (const u of entry?.upgrades || []) {
    if (upgradeIds.includes(u.id)) total += u.effects?.upkeepPerDay || 0;
  }
  return total;
}

// reason: unknown | not_owned_business | owned | requires | premises_level | not_supported | cant_afford
// level: the business's premises level (an upgrade's minLevel).
export function upgradeCheck(entry, upgradeId, { ownsBusiness, upgradeIds, money, level = 1 }) {
  const u = getUpgrade(entry, upgradeId);
  if (!u) return { ok: false, reason: 'unknown' };
  if (!ownsBusiness) return { ok: false, reason: 'not_owned_business', upgrade: u };
  if (upgradeIds.includes(u.id)) return { ok: false, reason: 'owned', upgrade: u };
  if (u.requires && !upgradeIds.includes(u.requires)) return { ok: false, reason: 'requires', upgrade: u };
  if ((u.minLevel || 1) > level) return { ok: false, reason: 'premises_level', upgrade: u };
  if (!isPlayable(entry) || !isUpgradeSupported(u)) return { ok: false, reason: 'not_supported', upgrade: u };
  if (money < u.cost) return { ok: false, reason: 'cant_afford', upgrade: u };
  return { ok: true, upgrade: u };
}

// ─── Premises levels ───────────────────────────────────────

export function premisesLevels(entry) {
  return entry?.premises || [];
}

// The level's definition; level 1 when the level is unknown.
export function premisesLevel(entry, level) {
  const levels = premisesLevels(entry);
  return levels.find(p => p.level === level) || levels[0] || null;
}

export function unlockedAt(item, level) {
  return (item.minLevel || 1) <= level;
}

// The live definition for a premises level. Effects replace the previous
// level's, so they are applied to the base definition only. Products, menu
// items and ingredients with a higher `minLevel` are left out; the full
// lists stay in allProducts / allMenu / allIngredients so a ledger keeps an
// entry for every item and an item unlocked later has somewhere to go.
export function applyPremises(baseDef, p) {
  if (!baseDef || !p) return baseDef;
  const e = p.effects || {};
  const customers = { ...baseDef.customers };
  if (e.trafficMult) customers.perDay = baseDef.customers.perDay * e.trafficMult;
  if (e.maxInside) customers.maxInside = e.maxInside;
  if (e.maxVisitors) customers.maxVisitors = e.maxVisitors;
  if (e.staticShare) customers.staticShare = e.staticShare;
  if (e.budgetMult) customers.budgetMult = e.budgetMult;
  const open = x => unlockedAt(x, p.level);
  const def = { ...baseDef, customers, premises: { level: p.level, stage: p.stage, title: p.title, access: p.access, layout: p.layout } };
  if (baseDef.products) {
    def.allProducts = baseDef.products.map(prod => ({
      ...prod,
      storeCap: e.storeCapMult ? Math.round(prod.storeCap * e.storeCapMult) : prod.storeCap,
      shelfCap: e.shelfCapMult ? Math.round(prod.shelfCap * e.shelfCapMult) : prod.shelfCap,
    }));
    def.products = def.allProducts.filter(open);
  }
  if (baseDef.menu) {
    def.allMenu = baseDef.menu;
    def.menu = baseDef.menu.filter(open);
  }
  if (baseDef.ingredients) {
    def.allIngredients = baseDef.ingredients;
    def.ingredients = baseDef.ingredients.filter(open);
  }
  return def;
}

export function premisesUpkeepPerDay(entry, level) {
  return premisesLevel(entry, level)?.effects?.upkeepPerDay || 0;
}

// The next level and whether it can be bought now.
// record: the business's ownership record (or null); facts as checkRequirements.
// reason: unknown | not_owned_business | max_level | not_opened | locked | cant_afford
// reached: the next level's milestone was already achieved (milestones.js),
// so it stays available even if a figure such as recent profit dips later.
export function premisesUpgradeCheck(entry, { record, money, facts, reached = false }) {
  const levels = premisesLevels(entry);
  if (!levels.length) return { ok: false, reason: 'unknown' };
  if (!record) return { ok: false, reason: 'not_owned_business' };
  const next = levels.find(p => p.level === (record.level || 1) + 1);
  if (!next) return { ok: false, reason: 'max_level' };
  if (record.openedDay == null) return { ok: false, reason: 'not_opened', next };
  const requirements = checkRequirements(next.requires, facts);
  if (!requirements.met && !reached) return { ok: false, reason: 'locked', next, requirements };
  const earned = { ...requirements, met: true, reached };
  if (!(money >= next.cost)) return { ok: false, reason: 'cant_afford', next, requirements: earned, shortfall: next.cost - (money || 0) };
  return { ok: true, next, requirements: earned };
}

// ─── Unlock requirements ───────────────────────────────────

// Requirement keys, in the order they are listed to the player.
// Empire-wide (business unlocks): totalRevenue, level, owns.
// One business (premises milestones; facts.business, see empire.js):
//   businessRevenue  its lifetime takings (rands)
//   customersServed  its lifetime paying customers
//   daysTrading      trading days it has closed
//   profitableDays   closed days with a net profit
//   staff            people working there now
//   fittings         equipment or upgrades it must own
//   recentProfit     its last N closed days averaged a net profit (needs N days)
const BUSINESS_REQUIREMENTS = ['businessRevenue', 'customersServed', 'daysTrading', 'profitableDays', 'staff'];

// facts: { totalRevenue, level, owns(id) -> bool, business? }
// business: { revenue, served, daysTrading, profitableDays, staff,
//             fittings[], recentNetCents(n) -> { days, avgCents } }
export function checkRequirements(unlock, facts) {
  const items = [];
  if (unlock?.totalRevenue) {
    items.push({ type: 'totalRevenue', need: unlock.totalRevenue, have: facts.totalRevenue, met: facts.totalRevenue >= unlock.totalRevenue });
  }
  if (unlock?.level) {
    items.push({ type: 'level', need: unlock.level, have: facts.level, met: facts.level >= unlock.level });
  }
  for (const id of unlock?.owns || []) {
    items.push({ type: 'owns', need: id, have: facts.owns(id), met: !!facts.owns(id) });
  }
  const b = facts.business || null;
  const value = {
    businessRevenue: b?.revenue, customersServed: b?.served, daysTrading: b?.daysTrading,
    profitableDays: b?.profitableDays, staff: b?.staff,
  };
  for (const type of BUSINESS_REQUIREMENTS) {
    if (!unlock?.[type]) continue;
    const have = Number.isFinite(value[type]) ? value[type] : 0;
    items.push({ type, need: unlock[type], have, met: have >= unlock[type] });
  }
  for (const id of unlock?.fittings || []) {
    const have = !!b?.fittings?.includes(id);
    items.push({ type: 'fitting', need: id, have, met: have });
  }
  if (unlock?.recentProfit) {
    const r = b?.recentNetCents ? b.recentNetCents(unlock.recentProfit) : { days: 0, avgCents: 0 };
    items.push({
      type: 'recentProfit', need: unlock.recentProfit, have: r.avgCents, days: r.days,
      met: r.days >= unlock.recentProfit && r.avgCents > 0,
    });
  }
  return { met: items.every(i => i.met), items };
}

// ─── Opportunities ─────────────────────────────────────────

// state: owned | ready (can be bought now) | cant_afford (unlocked, short of
//        cash) | locked (requirements not met) | coming_soon (configuration
//        only; requirements still tracked)
// facts also needs plotStatus(plotId) -> owned | available | locked | null,
// and money (rands) plus plot(plotId) -> plot definition to report cant_afford.
export function opportunityState(entry, facts) {
  const requirements = checkRequirements(entry.unlock, facts);
  if (facts.owns(entry.id)) return { state: 'owned', requirements };
  if (!isPlayable(entry)) return { state: 'coming_soon', requirements };
  const plotStatus = facts.plotStatus(entry.location.plotId);
  if (!requirements.met || plotStatus === 'locked') return { state: 'locked', requirements };
  if (facts.plot && Number.isFinite(facts.money)) {
    const price = purchasePrice(facts.plot(entry.location.plotId), plotStatus);
    if (facts.money < price) return { state: 'cant_afford', requirements };
  }
  return { state: 'ready', requirements };
}

export function equipmentCost(entry) {
  return (entry.equipment || []).reduce((sum, e) => sum + e.cost, 0);
}

// Daily wages for the planned staff plus utilities and rent.
export function plannedRunningCost(entry) {
  const wages = staffRoles(entry).reduce((sum, r) => sum + r.wagePerDay * (r.planned || 0), 0);
  return wages + (entry.operating?.utilitiesPerDay || 0) + (entry.operating?.rentPerDay || 0);
}

// ─── Buying a business ─────────────────────────────────────

// Buying a business buys its premises: the plot's price, nothing if the
// player already owns the land.
export function purchasePrice(plot, plotStatus) {
  if (!plot || plotStatus === 'owned') return 0;
  return plot.price || 0;
}

// Cash needed to buy, equip and stock the business before it can open.
export function startupCost(entry, plot, plotStatus) {
  return purchasePrice(plot, plotStatus) + equipmentCost(entry) + (entry.setup?.minStockValue || 0);
}

// reason: owned | not_playable | locked | cant_afford (with shortfall)
export function businessPurchaseCheck(entry, { owned, plot, plotStatus, requirementsMet, money }) {
  const price = purchasePrice(plot, plotStatus);
  if (owned) return { ok: false, reason: 'owned', price };
  if (!isPlayable(entry)) return { ok: false, reason: 'not_playable', price };
  if (!plot || !requirementsMet || plotStatus === 'locked') return { ok: false, reason: 'locked', price };
  if (!(money >= price)) return { ok: false, reason: 'cant_afford', price, shortfall: price - (money || 0) };
  return { ok: true, price };
}

// ─── Setup ─────────────────────────────────────────────────

// What a bought business needs before it can open, in order: each item of
// equipment, a minimum stock value (rands at cost) and one person in each
// staff role that is not optional. facts: { equipment: [ids], stockValue, staff: [{ roleKey }] }
export function setupSteps(entry, def, facts) {
  const steps = [];
  for (const e of entry.equipment || []) {
    steps.push({ type: 'equipment', id: e.id, name: e.name, cost: e.cost, done: facts.equipment.includes(e.id) });
  }
  const need = entry.setup?.minStockValue || 0;
  if (need > 0) steps.push({ type: 'stock', need, have: facts.stockValue, done: facts.stockValue >= need });
  // Roles of later premises levels are hired after opening, not set up.
  for (const role of staffRoles(entry).filter(r => (r.minLevel || 1) <= 1 && !r.optional)) {
    steps.push({
      type: 'staff', role: role.role, title: role.title, wagePerDay: role.wagePerDay,
      done: facts.staff.some(s => s.roleKey === role.role),
    });
  }
  const done = steps.filter(x => x.done).length;
  return { steps, done, total: steps.length, complete: done === steps.length };
}

// status: available | purchased | under_setup | ready_to_open | operational | closed
// A business that has opened stays operational or closed; before that its
// status follows the setup progress.
export function businessStatus(record, setup) {
  if (!record) return 'available';
  if (record.status === 'operational' || record.status === 'closed') return record.status;
  if (setup?.complete) return 'ready_to_open';
  return setup?.done > 0 ? 'under_setup' : 'purchased';
}

// reason: unknown | not_owned_business | owned | cant_afford
export function equipmentCheck(entry, equipmentId, { ownsBusiness, bought, money }) {
  const e = (entry?.equipment || []).find(x => x.id === equipmentId);
  if (!e) return { ok: false, reason: 'unknown' };
  if (!ownsBusiness) return { ok: false, reason: 'not_owned_business', equipment: e };
  if (bought.includes(e.id)) return { ok: false, reason: 'owned', equipment: e };
  if (!(money >= e.cost)) return { ok: false, reason: 'cant_afford', equipment: e, shortfall: e.cost - (money || 0) };
  return { ok: true, equipment: e };
}

// ─── Plots ─────────────────────────────────────────────────

// reason: owned | locked | no_price | no_business | cant_afford
// `plannedFor` is the catalogue entry planned for the plot, if any; land
// is only sold once that business can be opened.
export function plotPurchaseCheck(plot, { plotStatus, plannedFor, money }) {
  if (plotStatus === 'owned') return { ok: false, reason: 'owned' };
  if (plotStatus === 'locked') return { ok: false, reason: 'locked' };
  if (!plot.price) return { ok: false, reason: 'no_price' };
  if (!plannedFor || !isPlayable(plannedFor)) return { ok: false, reason: 'no_business' };
  if (money < plot.price) return { ok: false, reason: 'cant_afford' };
  return { ok: true };
}

export function businessForPlot(plotId) {
  return BUSINESS_CATALOG.find(b => b.location?.plotId === plotId) || null;
}

// ─── Staff ─────────────────────────────────────────────────

// Roles for a business: the catalogue's employees.
export function staffRoles(entry) {
  return entry?.employees || [];
}

export function getRole(entry, roleKey) {
  return staffRoles(entry).find(r => r.role === roleKey) || null;
}

// ─── Workstations ──────────────────────────────────────────

// Places at one workstation: the owned fittings' places plus the highest
// byLevel entry at or below the premises level.
export function workstationCapacity(entry, key, { level = 1, owned = [] } = {}) {
  const w = entry?.workstations?.[key];
  if (!w) return 0;
  let places = 0;
  for (const [id, n] of Object.entries(w.from || {})) if (owned.includes(id)) places += n;
  let byLevel = 0;
  for (const [lv, n] of Object.entries(w.byLevel || {})) if (Number(lv) <= level) byLevel = Math.max(byLevel, n);
  return places + byLevel;
}

// Every workstation with its places and how many are taken.
// staff: [{ roleKey }]. Each person takes a place at each of their role's stations.
export function workstationUse(entry, staff, facts = {}) {
  const used = {};
  for (const s of staff) {
    for (const key of getRole(entry, s.roleKey)?.stations || []) used[key] = (used[key] || 0) + 1;
  }
  return Object.entries(entry?.workstations || {}).map(([key, w]) => ({
    key, name: w.name, capacity: workstationCapacity(entry, key, facts), used: used[key] || 0,
  }));
}

// How many more people a role can take now: the fewest free places among
// its stations (0 when a station is full).
function freePlaces(role, stations) {
  if (!role.stations?.length) return 0;
  return Math.min(...role.stations.map(k => {
    const st = stations.find(x => x.key === k);
    return st ? Math.max(0, st.capacity - st.used) : 0;
  }));
}

// ─── Hiring ────────────────────────────────────────────────

// Who a new hire in this role would be. A character may play several
// people (the cast member fewest staff are playing; otherwise the role's
// own character); each person gets a name not in takenNames: the cast
// member's, then the role's names, then fallbackNames.
// staff: [{ characterId, name }] at the business. Null when the role has no art.
export function nextHire(role, def, staff, { fallbackNames = [], takenNames = [] } = {}) {
  const s = def?.staff?.[role.role] || {};
  const names = new Set([...staff.map(x => x.name), ...takenNames]);
  let characterId = role.characterId || s.characterId || null;
  let castName = null;
  if (s.cast?.length) {
    const uses = (c) => staff.filter(x => x.characterId === c.characterId).length;
    const member = s.cast.reduce((best, c) => (uses(c) < uses(best) ? c : best), s.cast[0]);
    characterId = member.characterId;
    castName = member.name;
  }
  if (!characterId) return null;
  const pool = [castName, s.name, ...(s.names || []), ...fallbackNames].filter(Boolean);
  let name = pool.find(n => !names.has(n));
  for (let i = 2; !name; i++) if (!names.has(`${pool[0]} ${i}`)) name = `${pool[0]} ${i}`;
  return { characterId, name };
}

// One row per role. staff: [{ roleKey }] at the business.
// facts: level (premises level), owned (equipment and upgrade ids).
//   filled   people in the role
//   slots    the most the role could have now (filled + free places)
//   reason   open | no_workstation | not_playable | premises_level | needs_equipment
//   blockedBy  the full workstation's key (no_workstation)
export function hiringSlots(entry, def, staff, { level = 1, owned = [] } = {}) {
  const stations = workstationUse(entry, staff, { level, owned });
  return staffRoles(entry).map(role => {
    const filled = staff.filter(s => s.roleKey === role.role).length;
    const missing = (role.needs || []).filter(id => !owned.includes(id));
    const free = freePlaces(role, stations);
    let reason = 'open';
    let blockedBy = null;
    if (!isPlayable(entry) || !def?.staff?.[role.role]) reason = 'not_playable';
    else if ((role.minLevel || 1) > level) reason = 'premises_level';
    else if (missing.length) reason = 'needs_equipment';
    else if (free <= 0) {
      reason = 'no_workstation';
      blockedBy = (role.stations || []).find(k => {
        const st = stations.find(x => x.key === k);
        return !st || st.used >= st.capacity;
      }) || null;
    }
    return { role, filled, slots: filled + (reason === 'open' ? free : 0), free, canHire: reason === 'open', reason, missing, blockedBy };
  });
}

// ─── Growth preview ────────────────────────────────────────

// What one premises level actually provides, from the catalogue and the
// base definition: customers, room, stock space, the items on sale, the
// workstation places (with the fittings in `owned`), the roles it opens and
// its running cost. Used to compare levels before paying (docs/GROWTH.md).
export function levelFacts(entry, baseDef, p, owned = []) {
  const def = applyPremises(baseDef, p);
  const food = !!def.menu;
  const items = food ? def.menu : (def.products || []);
  const stockList = food ? def.ingredients : def.products;
  return {
    level: p.level,
    stage: p.stage,
    title: p.title,
    text: p.text || '',
    access: p.access,
    cost: p.cost || 0,
    requires: p.requires || null,
    perDay: def.customers?.perDay || 0,
    maxInside: def.customers?.maxInside || 0,
    maxVisitors: def.customers?.maxVisitors || 0,
    stockCap: (stockList || []).reduce((t, x) => t + (x.storeCap || 0), 0),
    shelfCap: food ? 0 : (def.products || []).reduce((t, x) => t + (x.shelfCap || 0), 0),
    items: items.map(x => ({ id: x.id, name: x.name, minLevel: x.minLevel || 1 })),
    stations: Object.entries(entry.workstations || {}).map(([key, w]) => ({
      key, name: w.name, capacity: workstationCapacity(entry, key, { level: p.level, owned }),
    })),
    roles: staffRoles(entry).filter(r => (r.minLevel || 1) === p.level && !r.planned).map(r => r.title),
    upkeepPerDay: p.effects?.upkeepPerDay || 0,
  };
}

// Every premises level with its facts and the change from the current level.
export function growthPreview(entry, baseDef, { level = 1, owned = [] } = {}) {
  const levels = premisesLevels(entry);
  if (!baseDef || !levels.length) return [];
  const now = levelFacts(entry, baseDef, premisesLevel(entry, level), owned);
  return levels.map(p => {
    const f = levelFacts(entry, baseDef, p, owned);
    const before = new Set(now.items.map(i => i.id));
    return {
      ...f,
      state: p.level < level ? 'done' : p.level === level ? 'current' : p.level === level + 1 ? 'next' : 'later',
      change: {
        perDay: f.perDay - now.perDay,
        maxInside: f.maxInside - now.maxInside,
        maxVisitors: f.maxVisitors - now.maxVisitors,
        stockCap: f.stockCap - now.stockCap,
        shelfCap: f.shelfCap - now.shelfCap,
        newItems: f.items.filter(i => !before.has(i.id)).map(i => i.name),
        stations: f.stations
          .map(st => ({ ...st, from: now.stations.find(x => x.key === st.key)?.capacity || 0 }))
          .filter(st => st.capacity !== st.from),
        upkeepPerDay: f.upkeepPerDay - now.upkeepPerDay,
      },
    };
  });
}

// What one fitting (equipment upgrade) adds: workstation places and the
// roles that need it.
export function fittingFacts(entry, fittingId) {
  const stations = Object.entries(entry.workstations || {})
    .filter(([, w]) => w.from?.[fittingId])
    .map(([key, w]) => ({ key, name: w.name, places: w.from[fittingId] }));
  const roles = staffRoles(entry).filter(r => (r.needs || []).includes(fittingId)).map(r => r.title);
  return { stations, roles };
}

// A rough expected gain from a premises level, from recent trading: gross
// profit grows with the customer target, less the extra running cost. Only
// an estimate: staff, stock and prices must keep up. Needs `minDays` closed
// days. history: ledger.history rows (newest last).
export function growthEstimate(history, now, next, { days = 7, minDays = 3 } = {}) {
  const rows = (history || []).slice(-days);
  if (rows.length < minDays || !(now.perDay > 0)) return { enough: false, days: rows.length, minDays };
  const avgGrossCents = rows.reduce((t, d) => t + (d.grossCents || 0), 0) / rows.length;
  const avgNetCents = rows.reduce((t, d) => t + (d.netCents || 0), 0) / rows.length;
  const extraGrossCents = Math.round(avgGrossCents * (next.perDay / now.perDay - 1));
  const extraCostCents = Math.round((next.upkeepPerDay - now.upkeepPerDay) * 100);
  const extraNetCents = extraGrossCents - extraCostCents;
  const costCents = Math.round((next.cost || 0) * 100);
  return {
    enough: true,
    days: rows.length,
    avgGrossCents: Math.round(avgGrossCents),
    avgNetCents: Math.round(avgNetCents),
    extraGrossCents,
    extraCostCents,
    extraNetCents,
    paybackDays: extraNetCents > 0 ? Math.ceil(costCents / extraNetCents) : null,
  };
}
