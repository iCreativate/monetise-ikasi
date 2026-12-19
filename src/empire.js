// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Business ownership (the player's empire)
// ═══════════════════════════════════════════════════════════════
// Connects the business registry to G: which businesses the player owns,
// their status and setup, facility upgrades, plot purchases,
// opportunities, the portfolio and hiring status. State lives in G.empire
// (plain data, saved by save.js). The rules themselves are in
// business-registry.js; buying, setting up and opening are in ownership.js.
//
// G.empire = {
//   businesses: { [id]: { plotId, status: 'setup' | 'operational' | 'closed',
//     purchasedDay, openedDay (null until first opened), level (premises
//     level, 1 = as bought), upgrades: [ids], equipment: [ids],
//     costs: { purchaseCents, setupCents, upgradesCents, premisesCents } } },
//   log: [{ day, businessId, kind, amountCents, label }]   // newest last
// }

import { G } from './game.js';
import { BUSINESSES } from './business-config.js';
import { TOWNSHIP_WORLD } from './world-config.js';
import {
  getCatalog, getCatalogEntry, applyUpgrades, upgradeUpkeepPerDay, upgradeCheck,
  opportunityState, plotPurchaseCheck, businessForPlot, hiringSlots,
  setupSteps, businessStatus, equipmentCost, applyPremises, premisesLevel, premisesUpkeepPerDay,
  premisesUpgradeCheck,
} from './business-registry.js';
import { inventoryValueCents } from './inventory.js';
import { levelForXp, earnedXp } from './progress.js';
import { requestSave } from './save-events.js';

const LOG_MAX = 100;

const resolved = new Map();   // businessId -> { key, def }

function record(id) {
  return G.empire?.businesses?.[id] || null;
}

export function getBusinessRecord(id) {
  return record(id);
}

export function ownsBusiness(id) {
  return !!record(id);
}

export function ownedBusinessIds() {
  return Object.keys(G.empire?.businesses || {});
}

export function ownsAnyBusiness() {
  return ownedBusinessIds().length > 0;
}

export function ownedUpgrades(id) {
  return record(id)?.upgrades || [];
}

export function emptyEmpire() {
  return { businesses: {}, log: [] };
}

export function newBusinessRecord(plotId, purchaseCents) {
  return {
    plotId,
    status: 'setup',
    purchasedDay: G.day,
    openedDay: null,
    level: 1,
    upgrades: [],
    equipment: [],
    costs: { purchaseCents, setupCents: 0, upgradesCents: 0, premisesCents: 0 },
  };
}

// Every purchase the empire makes (business, equipment, upgrade, land,
// hire) is written here; stock and sales are in the business ledger.
export function logTransaction(businessId, kind, amountCents, label = '') {
  if (!G.empire.log) G.empire.log = [];
  G.empire.log.push({ day: G.day, businessId, kind, amountCents: Math.round(amountCents), label });
  if (G.empire.log.length > LOG_MAX) G.empire.log.splice(0, G.empire.log.length - LOG_MAX);
}

// ─── Status and setup ──────────────────────────────────────

// The single running ledger belongs to one business (G.business).
function ledgerFor(id) {
  return G.business && G.business.businessId === id ? G.business : null;
}

export function getSetup(id) {
  const entry = getCatalogEntry(id);
  const rec = record(id);
  if (!entry || !rec) return null;
  const def = resolveBusinessDef(entry.playableDef);
  const ledger = ledgerFor(id);
  return setupSteps(entry, def, {
    equipment: rec.equipment || [],
    stockValue: def && ledger ? inventoryValueCents(def, ledger) / 100 : 0,
    staff: G.agents.filter(a => a.roleKey !== 'ceo').map(a => ({ roleKey: a.roleKey })),
  });
}

export function getBusinessStatus(id) {
  const rec = record(id);
  return businessStatus(rec, rec ? getSetup(id) : null);
}

export function isOperational(id) {
  return record(id)?.status === 'operational';
}

// Premises level of a business (1 when not owned).
export function premisesLevelOf(id) {
  return record(id)?.level || 1;
}

// The premises level's definition (stage, access, layout, effects).
export function getPremises(id) {
  return premisesLevel(getCatalogEntry(id), premisesLevelOf(id));
}

// The definition the live systems use: the base definition at this
// business's premises level, with its owned upgrades applied. Cached until
// the level or the upgrades change.
export function resolveBusinessDef(id) {
  const base = BUSINESSES[id];
  if (!base) return null;
  const entry = getCatalogEntry(id);
  const upgrades = ownedUpgrades(id);
  const level = premisesLevelOf(id);
  const key = `${level}|${upgrades.join(',')}`;
  const hit = resolved.get(id);
  if (hit && hit.key === key && hit.base === base) return hit.def;
  const def = applyUpgrades(applyPremises(base, premisesLevel(entry, level)), entry, upgrades);
  resolved.set(id, { key, base, def });
  return def;
}

// Running cost of owned upgrades and premises, added to the daily costs (economy.js).
export function empireUpkeepPerDay() {
  let total = 0;
  for (const id of Object.keys(G.empire?.businesses || {})) {
    const entry = getCatalogEntry(id);
    total += upgradeUpkeepPerDay(entry, ownedUpgrades(id));
    total += premisesUpkeepPerDay(entry, premisesLevelOf(id));
  }
  return total;
}

export function checkPremisesUpgrade(id) {
  return premisesUpgradeCheck(getCatalogEntry(id), { record: record(id), money: G.money, facts: empireFacts() });
}

// ─── Facts for the registry ────────────────────────────────

export function plotStatus(plotId) {
  const plot = TOWNSHIP_WORLD.plots.find(p => p.id === plotId);
  if (!plot) return null;
  return G.world?.plots?.[plotId] || plot.status;
}

export function plotDef(plotId) {
  return TOWNSHIP_WORLD.plots.find(p => p.id === plotId) || null;
}

export function empireFacts() {
  return {
    totalRevenue: G.totalRevenue || 0,
    level: levelForXp(earnedXp()),
    owns: ownsBusiness,
    plotStatus,
    plot: plotDef,
    money: G.money,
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
  const rec = record(businessId);
  rec.upgrades.push(upgradeId);
  rec.costs.upgradesCents += Math.round(check.upgrade.cost * 100);
  logTransaction(businessId, 'upgrade', -check.upgrade.cost * 100, check.upgrade.title);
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
  logTransaction(null, 'land', -plot.price * 100, plotId);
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

// ─── Portfolio ─────────────────────────────────────────────

// One row per owned business. Figures come from its ledger (lifetime
// takings, cost of goods and day-close expenses); book value is what was
// paid for premises, equipment and upgrades plus the stock held at cost.
export function getPortfolio() {
  return ownedBusinessIds().map(id => {
    const entry = getCatalogEntry(id);
    const rec = record(id);
    const def = resolveBusinessDef(entry?.playableDef);
    const ledger = ledgerFor(id);
    const L = ledger?.lifetime;
    const revenueCents = L?.revenueCents || 0;
    const cogsCents = L?.cogsCents || 0;
    const expensesCents = ledger?.stats?.expensesCents || 0;
    const stockCents = def && ledger ? inventoryValueCents(def, ledger) : 0;
    const c = rec.costs || { purchaseCents: 0, setupCents: 0, upgradesCents: 0 };
    const invested = c.purchaseCents + c.setupCents + c.upgradesCents + (c.premisesCents || 0);
    return {
      id,
      entry,
      record: rec,
      status: getBusinessStatus(id),
      setup: getSetup(id),
      purchaseCents: c.purchaseCents,
      investedCents: invested,
      valueCents: invested + stockCents,
      premises: premisesLevel(entry, rec.level || 1),
      stockCents,
      revenueCents,
      expensesCents: cogsCents + expensesCents,
      netCents: revenueCents - cogsCents - expensesCents,
      employees: G.agents.filter(a => a.roleKey !== 'ceo').length,
      upgrades: rec.upgrades.length,
      upgradesTotal: entry?.upgrades?.length || 0,
      setupCostCents: equipmentCost(entry) * 100,
    };
  });
}
