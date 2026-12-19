// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Business ownership (the player's empire)
// ═══════════════════════════════════════════════════════════════
// Connects the business registry to G: which businesses the player owns,
// their facility upgrades, plot purchases, opportunities and hiring
// status. State lives in G.empire (plain data, saved by save.js).
// The rules themselves are in business-registry.js.

import { G } from './game.js';
import { BUSINESSES } from './business-config.js';
import { TOWNSHIP_WORLD } from './world-config.js';
import {
  getCatalog, getCatalogEntry, applyUpgrades, upgradeUpkeepPerDay, upgradeCheck,
  opportunityState, plotPurchaseCheck, businessForPlot, hiringSlots,
} from './business-registry.js';
import { levelForXp, earnedXp } from './progress.js';
import { requestSave } from './save-events.js';

const resolved = new Map();   // businessId -> { key, def }

function record(id) {
  return G.empire?.businesses?.[id] || null;
}

export function ownsBusiness(id) {
  return !!record(id);
}

export function ownedUpgrades(id) {
  return record(id)?.upgrades || [];
}

// Called when a run starts with a playable business.
export function registerOwnedBusiness(id, plotId) {
  if (!G.empire) G.empire = { businesses: {} };
  if (!G.empire.businesses[id]) {
    G.empire.businesses[id] = { plotId, upgrades: [], openedDay: G.day };
  }
}

// The definition the live systems use: the base definition with this
// business's owned upgrades applied. Cached until the upgrades change.
export function resolveBusinessDef(id) {
  const base = BUSINESSES[id];
  if (!base) return null;
  const upgrades = ownedUpgrades(id);
  const key = upgrades.join(',');
  const hit = resolved.get(id);
  if (hit && hit.key === key && hit.base === base) return hit.def;
  const def = applyUpgrades(base, getCatalogEntry(id), upgrades);
  resolved.set(id, { key, base, def });
  return def;
}

// Running cost of owned upgrades, added to the daily costs (economy.js).
export function empireUpkeepPerDay() {
  let total = 0;
  for (const id of Object.keys(G.empire?.businesses || {})) {
    total += upgradeUpkeepPerDay(getCatalogEntry(id), ownedUpgrades(id));
  }
  return total;
}

// ─── Facts for the registry ────────────────────────────────

export function plotStatus(plotId) {
  const plot = TOWNSHIP_WORLD.plots.find(p => p.id === plotId);
  if (!plot) return null;
  return G.world?.plots?.[plotId] || plot.status;
}

export function empireFacts() {
  return {
    totalRevenue: G.totalRevenue || 0,
    level: levelForXp(earnedXp()),
    owns: ownsBusiness,
    plotStatus,
  };
}

// ─── Opportunities ─────────────────────────────────────────

// Every catalogue business in the approved order, with its state and
// requirement progress.
export function getOpportunities() {
  const facts = empireFacts();
  return getCatalog().map(entry => ({ entry, ...opportunityState(entry, facts) }));
}

// ─── Upgrades ──────────────────────────────────────────────

export function checkUpgrade(businessId, upgradeId) {
  return upgradeCheck(getCatalogEntry(businessId), upgradeId, {
    ownsBusiness: ownsBusiness(businessId),
    upgradeIds: ownedUpgrades(businessId),
    money: G.money,
  });
}

export function buyUpgrade(businessId, upgradeId) {
  const check = checkUpgrade(businessId, upgradeId);
  if (!check.ok) return check;
  G.money -= check.upgrade.cost;
  record(businessId).upgrades.push(upgradeId);
  G.uiDirty = true;
  requestSave('upgrade');
  return check;
}

// ─── Plots ─────────────────────────────────────────────────

export function checkPlotPurchase(plotId) {
  const plot = TOWNSHIP_WORLD.plots.find(p => p.id === plotId);
  if (!plot) return { ok: false, reason: 'unknown' };
  return plotPurchaseCheck(plot, {
    plotStatus: plotStatus(plotId),
    plannedFor: businessForPlot(plotId),
    money: G.money,
  });
}

// Only succeeds when the business planned for the plot is playable, so
// no plot can be bought in the current game.
export function buyPlot(plotId) {
  const check = checkPlotPurchase(plotId);
  if (!check.ok) return check;
  const plot = TOWNSHIP_WORLD.plots.find(p => p.id === plotId);
  G.money -= plot.price;
  G.world.plots[plotId] = 'owned';
  G.uiDirty = true;
  requestSave('plot');
  return { ok: true, plot };
}

// ─── Staff ─────────────────────────────────────────────────

export function getHiringStatus(businessId) {
  const entry = getCatalogEntry(businessId);
  if (!entry) return [];
  const staff = G.agents.filter(a => a.roleKey !== 'ceo')
    .map(a => ({ roleKey: a.roleKey, characterId: a.characterId || null }));
  return hiringSlots(entry, BUSINESSES[entry.playableDef], staff);
}
