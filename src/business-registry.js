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

export function upgradeUpkeepPerDay(entry, upgradeIds) {
  let total = 0;
  for (const u of entry?.upgrades || []) {
    if (upgradeIds.includes(u.id)) total += u.effects?.upkeepPerDay || 0;
  }
  return total;
}

// reason: unknown | not_owned_business | owned | requires | not_supported | cant_afford
export function upgradeCheck(entry, upgradeId, { ownsBusiness, upgradeIds, money }) {
  const u = getUpgrade(entry, upgradeId);
  if (!u) return { ok: false, reason: 'unknown' };
  if (!ownsBusiness) return { ok: false, reason: 'not_owned_business', upgrade: u };
  if (upgradeIds.includes(u.id)) return { ok: false, reason: 'owned', upgrade: u };
  if (u.requires && !upgradeIds.includes(u.requires)) return { ok: false, reason: 'requires', upgrade: u };
  if (!isPlayable(entry) || !isUpgradeSupported(u)) return { ok: false, reason: 'not_supported', upgrade: u };
  if (money < u.cost) return { ok: false, reason: 'cant_afford', upgrade: u };
  return { ok: true, upgrade: u };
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

// state: owned | ready (can be opened now) | locked (requirements not met)
//        | coming_soon (configuration only; requirements still tracked)
// facts also needs plotStatus(plotId) -> owned | available | locked | null.
export function opportunityState(entry, facts) {
  const requirements = checkRequirements(entry.unlock, facts);
  if (facts.owns(entry.id)) return { state: 'owned', requirements };
  if (!isPlayable(entry)) return { state: 'coming_soon', requirements };
  const plotStatus = facts.plotStatus(entry.location.plotId);
  if (!requirements.met || plotStatus === 'locked') return { state: 'locked', requirements };
  return { state: 'ready', requirements };
}

export function equipmentCost(entry) {
  return (entry.equipment || []).reduce((sum, e) => sum + e.cost, 0);
}

// Daily wages for the planned staff plus utilities.
export function plannedRunningCost(entry, def) {
  const wages = staffRoles(entry, def).reduce((sum, r) => sum + r.wagePerDay * r.slots, 0);
  return wages + (entry.operating?.utilitiesPerDay || 0);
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

// staff: [{ roleKey, characterId }]. Every hire needs their own
// character; one character never plays two people.
// reason: open | full | character_in_use | not_playable
export function hiringSlots(entry, def, staff) {
  const usedCharacters = new Set(staff.map(s => s.characterId).filter(Boolean));
  return staffRoles(entry, def).map(role => {
    const filled = staff.filter(s => s.roleKey === role.role).length;
    let reason = 'open';
    if (!isPlayable(entry)) reason = 'not_playable';
    else if (filled >= role.slots) reason = 'full';
    else if (usedCharacters.has(role.characterId)) reason = 'character_in_use';
    return { role, filled, slots: role.slots, canHire: reason === 'open', reason };
  });
}
