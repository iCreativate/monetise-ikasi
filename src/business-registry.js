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

export function isUpgradeSupported(upgrade) {
  return Object.keys(upgrade.effects || {}).every(k => SUPPORTED_UPGRADE_EFFECTS.includes(k));
}

// ─── Upgrades ──────────────────────────────────────────────

// The live definition with owned upgrades applied, in catalogue order.
// The base definition is never modified.
export function applyUpgrades(baseDef, entry, upgradeIds) {
  const owned = (entry?.upgrades || []).filter(u => upgradeIds.includes(u.id));
  if (!baseDef || !owned.length) return baseDef;
  if (baseDef.model === 'food') return applyFoodUpgrades(baseDef, owned);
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

// A food business: prepSlots adds orders each cook works on at once;
// demandMult makes those menu items more popular with every customer.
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

// The live definition for a premises level. Effects replace the previous
// level's, so they are applied to the base definition only.
export function applyPremises(baseDef, p) {
  if (!baseDef || !p) return baseDef;
  const e = p.effects || {};
  const customers = { ...baseDef.customers };
  if (e.trafficMult) customers.perDay = baseDef.customers.perDay * e.trafficMult;
  if (e.maxInside) customers.maxInside = e.maxInside;
  if (e.maxVisitors) customers.maxVisitors = e.maxVisitors;
  if (e.staticShare) customers.staticShare = e.staticShare;
  return {
    ...baseDef,
    customers,
    products: baseDef.products?.map(prod => ({
      ...prod,
      storeCap: e.storeCapMult ? Math.round(prod.storeCap * e.storeCapMult) : prod.storeCap,
      shelfCap: e.shelfCapMult ? Math.round(prod.shelfCap * e.shelfCapMult) : prod.shelfCap,
    })),
    premises: { level: p.level, stage: p.stage, title: p.title, access: p.access, layout: p.layout },
  };
}

export function premisesUpkeepPerDay(entry, level) {
  return premisesLevel(entry, level)?.effects?.upkeepPerDay || 0;
}

// The next level and whether it can be bought now.
// record: the business's ownership record (or null); facts as checkRequirements.
// reason: unknown | not_owned_business | max_level | not_opened | locked | cant_afford
export function premisesUpgradeCheck(entry, { record, money, facts }) {
  const levels = premisesLevels(entry);
  if (!levels.length) return { ok: false, reason: 'unknown' };
  if (!record) return { ok: false, reason: 'not_owned_business' };
  const next = levels.find(p => p.level === (record.level || 1) + 1);
  if (!next) return { ok: false, reason: 'max_level' };
  if (record.openedDay == null) return { ok: false, reason: 'not_opened', next };
  const requirements = checkRequirements(next.requires, facts);
  if (!requirements.met) return { ok: false, reason: 'locked', next, requirements };
  if (!(money >= next.cost)) return { ok: false, reason: 'cant_afford', next, requirements, shortfall: next.cost - (money || 0) };
  return { ok: true, next, requirements };
}

// ─── Unlock requirements ───────────────────────────────────

// facts: { totalRevenue, level, owns(id) -> bool }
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
export function plannedRunningCost(entry, def) {
  const wages = staffRoles(entry, def).reduce((sum, r) => sum + r.wagePerDay * r.slots, 0);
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
// staff role. facts: { equipment: [ids], stockValue, staff: [{ roleKey }] }
export function setupSteps(entry, def, facts) {
  const steps = [];
  for (const e of entry.equipment || []) {
    steps.push({ type: 'equipment', id: e.id, name: e.name, cost: e.cost, done: facts.equipment.includes(e.id) });
  }
  const need = entry.setup?.minStockValue || 0;
  if (need > 0) steps.push({ type: 'stock', need, have: facts.stockValue, done: facts.stockValue >= need });
  // Roles of later premises levels are hired after opening, not set up.
  for (const role of staffRoles(entry, def).filter(r => (r.minLevel || 1) <= 1)) {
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

// Roles for a business: the catalogue's employees, or the playable
// definition's assistant for the spaza.
export function staffRoles(entry, def) {
  if (entry.employees) return entry.employees;
  if (!def?.assistant) return [];
  const a = def.assistant;
  return [{ role: a.roleKey, title: a.title || a.name, characterId: a.characterId, wagePerDay: a.dailyWage, slots: 1 }];
}

// The character a new hire in this role would be, or null when every one
// the role can use is already working. A role with a cast (business-config
// staff[role].cast) takes the first cast member not in use.
export function nextCharacterFor(role, def, usedCharacters) {
  const cast = def?.staff?.[role.role]?.cast;
  if (cast) return cast.find(c => !usedCharacters.has(c.characterId))?.characterId || null;
  return role.characterId && usedCharacters.has(role.characterId) ? null : (role.characterId || null);
}

// staff: [{ roleKey, characterId }]. Every hire needs their own
// character; one character never plays two people.
// facts: level (premises level), owned (equipment and upgrade ids).
// reason: open | full | character_in_use | not_playable | premises_level | needs_equipment
export function hiringSlots(entry, def, staff, { level = 1, owned = [] } = {}) {
  const usedCharacters = new Set(staff.map(s => s.characterId).filter(Boolean));
  return staffRoles(entry, def).map(role => {
    const filled = staff.filter(s => s.roleKey === role.role).length;
    const missing = (role.needs || []).filter(id => !owned.includes(id));
    let reason = 'open';
    if (!isPlayable(entry)) reason = 'not_playable';
    else if (filled >= role.slots) reason = 'full';
    else if ((role.minLevel || 1) > level) reason = 'premises_level';
    else if (missing.length) reason = 'needs_equipment';
    else if ((role.characterId || def?.staff?.[role.role]?.cast) && !nextCharacterFor(role, def, usedCharacters)) reason = 'character_in_use';
    return { role, filled, slots: role.slots, canHire: reason === 'open', reason, missing };
  });
}
