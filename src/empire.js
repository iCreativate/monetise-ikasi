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
//     costs: { purchaseCents, setupCents, upgradesCents, premisesCents },
//     arrears: { rentCents, utilitiesCents, upkeepCents }  // owed, unpaid
//     arrearsDays (closes in a row with arrears), closedFor: null | 'arrears',
//     arrearsPaidToday: arrears lines paid since the last close } },
//   log: [{ day, businessId, kind, amountCents, label }],  // newest last
//   loan: null | distress-rules.js newLoan(),
//   distress: { bankruptDays },  // closes in a row at risk of bankruptcy
//   milestones: { reached: [...] }  // premises upgrade milestones (milestone-rules.js)
// }

import { G } from './game.js';
import { BUSINESSES, WORKFORCE } from './business-config.js';
import { TOWNSHIP_WORLD } from './world-config.js';
import {
  getCatalog, getCatalogEntry, applyUpgrades, upgradeUpkeepPerDay, upgradeCheck,
  opportunityState, plotPurchaseCheck, businessForPlot, hiringSlots, workstationUse, nextHire,
  setupSteps, businessStatus, equipmentCost, applyPremises, premisesLevel, premisesUpkeepPerDay,
  premisesUpgradeCheck, premisesLevels, growthPreview, growthEstimate, fittingFacts, checkRequirements,
} from './business-registry.js';
import { inventoryValueCents, recordCapital } from './inventory.js';
import { ingredientValueCents } from './kitchen.js';
import { levelForXp, earnedXp } from './progress.js';
import { requestSave } from './save-events.js';
import { emptyAutomation } from './automation-rules.js';
import { emptyProcurement } from './procurement-rules.js';
import { emptyArrears } from './distress-rules.js';
import { emptyMilestones, hasReached } from './milestone-rules.js';
import { rebuildTicks } from './map.js';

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
  return {
    businesses: {}, log: [], automation: emptyAutomation(), loan: null, distress: { bankruptDays: 0 },
    procurement: emptyProcurement(), milestones: emptyMilestones(),
  };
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
    arrears: emptyArrears(),
    arrearsDays: 0,
    closedFor: null,
    arrearsPaidToday: emptyArrears(),
  };
}

// Every purchase the empire makes (business, equipment, upgrade, land,
// hire) is written here; stock and sales are in the business ledger.
// Money spent on premises, equipment and upgrades: investment, kept apart
// from operating costs in the business's books.
const CAPITAL_KINDS = ['purchase', 'equipment', 'upgrade', 'premises'];

export function logTransaction(businessId, kind, amountCents, label = '') {
  if (!G.empire.log) G.empire.log = [];
  G.empire.log.push({ day: G.day, businessId, kind, amountCents: Math.round(amountCents), label });
  const ledger = businessId && ledgerFor(businessId);
  if (ledger && CAPITAL_KINDS.includes(kind) && amountCents < 0) recordCapital(ledger, -amountCents);
  if (G.empire.log.length > LOG_MAX) G.empire.log.splice(0, G.empire.log.length - LOG_MAX);
}

// ─── Status and setup ──────────────────────────────────────

// The spaza's ledger is G.business; every other business's is in G.ledgers.
export function ledgerFor(id) {
  if (G.business && G.business.businessId === id) return G.business;
  return G.ledgers?.[id] || null;
}

// The people working for a business. Hires from before businessId was
// saved work for the shop.
export function staffOf(id) {
  return G.agents.filter(a => a.roleKey !== 'ceo' && (a.businessId || G.business?.businessId) === id);
}

// Stock held at cost, in cents: shop products, or a kitchen's ingredients.
export function stockValueCents(def, ledger) {
  if (!def || !ledger) return 0;
  return ledger.kind === 'food' ? ingredientValueCents(def, ledger) : inventoryValueCents(def, ledger);
}

export function getSetup(id) {
  const entry = getCatalogEntry(id);
  const rec = record(id);
  if (!entry || !rec) return null;
  const def = resolveBusinessDef(entry.playableDef);
  const ledger = ledgerFor(id);
  return setupSteps(entry, def, {
    equipment: rec.equipment || [],
    stockValue: stockValueCents(def, ledger) / 100,
    staff: staffOf(id).map(a => ({ roleKey: a.roleKey })),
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

// Running cost of one owned business's upgrades, premises and utilities.
export function businessUpkeepPerDay(id) {
  const entry = getCatalogEntry(id);
  if (!entry || !record(id)) return 0;
  return upgradeUpkeepPerDay(entry, ownedUpgrades(id))
    + premisesUpkeepPerDay(entry, premisesLevelOf(id))
    + (BUSINESSES[entry.playableDef]?.utilitiesPerDay || 0);
}

// Added to the daily costs (economy.js).
export function empireUpkeepPerDay() {
  let total = 0;
  for (const id of Object.keys(G.empire?.businesses || {})) total += businessUpkeepPerDay(id);
  return total;
}

export function milestoneReached(id, level) {
  return hasReached(G.empire?.milestones, id, level);
}

export function checkPremisesUpgrade(id) {
  return premisesUpgradeCheck(getCatalogEntry(id), {
    record: record(id), money: G.money, facts: businessFacts(id),
    reached: milestoneReached(id, premisesLevelOf(id) + 1),
  });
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

// Empire facts plus one business's own record, for its premises
// milestones (checkRequirements): takings and customers from its ledger,
// closed and profitable trading days, its staff and fittings.
export function businessFacts(id) {
  const ledger = ledgerFor(id);
  const history = ledger?.history || [];
  return {
    ...empireFacts(),
    business: {
      revenue: (ledger?.lifetime?.revenueCents || 0) / 100,
      served: ledger?.lifetime?.sales || 0,
      daysTrading: ledger?.stats?.daysClosed || 0,
      profitableDays: ledger?.stats?.profitableDays || 0,
      staff: staffOf(id).length,
      fittings: ownedFittings(id),
      recentNetCents: (n) => {
        const rows = history.slice(-n);
        const avgCents = rows.length ? Math.round(rows.reduce((t, d) => t + (d.netCents || 0), 0) / rows.length) : 0;
        return { days: rows.length, avgCents };
      },
    },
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
    level: premisesLevelOf(businessId),
  });
}

// Equipment and upgrades a business has bought (what its staff can work with).
export function ownedFittings(businessId) {
  const rec = record(businessId);
  return rec ? [...(rec.equipment || []), ...(rec.upgrades || [])] : [];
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

function staffFacts(businessId) {
  return staffOf(businessId).map(a => ({ roleKey: a.roleKey, characterId: a.characterId || null, name: a.name }));
}

function capacityFacts(businessId) {
  return { level: premisesLevelOf(businessId), owned: ownedFittings(businessId) };
}

// Each role's hiring row (business-registry.js hiringSlots); an open role
// also names who would be hired next.
export function getHiringStatus(businessId) {
  const entry = getCatalogEntry(businessId);
  if (!entry) return [];
  const def = BUSINESSES[entry.playableDef];
  const staff = staffFacts(businessId);
  const takenNames = G.agents.filter(a => a.roleKey !== 'ceo').map(a => a.name);
  return hiringSlots(entry, def, staff, capacityFacts(businessId)).map(x => (x.canHire
    ? { ...x, next: nextHire(x.role, def, staff, { fallbackNames: WORKFORCE.staffNames, takenNames }) }
    : x));
}

// Each workstation of the business: { key, name, capacity, used }.
export function getWorkstations(businessId) {
  const entry = getCatalogEntry(businessId);
  if (!entry) return [];
  return workstationUse(entry, staffFacts(businessId), capacityFacts(businessId));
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
    const stockCents = stockValueCents(def, ledger);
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
      cogsCents,
      opexCents: expensesCents,
      costs: ledger?.stats?.costs || null,
      stockBoughtCents: L?.purchasesCents || 0,
      capital: { ...c, premisesCents: c.premisesCents || 0 },
      expensesCents: cogsCents + expensesCents,
      netCents: revenueCents - cogsCents - expensesCents,
      employees: staffOf(id).length,
      upgrades: rec.upgrades.length,
      upgradesTotal: entry?.upgrades?.length || 0,
      setupCostCents: equipmentCost(entry) * 100,
    };
  });
}

// ─── Growth ────────────────────────────────────────────────

// Ticks the premises are closed while builders work when going from one
// level to another: none when the building keeps its layout.
export function premisesDowntimeTicks(entry, fromLevel, toLevel) {
  const from = premisesLevel(entry, fromLevel)?.layout;
  const to = premisesLevel(entry, toLevel)?.layout;
  const L = to && TOWNSHIP_WORLD.plan.premisesLayouts[to];
  if (!L || from === to) return 0;
  return rebuildTicks(L.w, L.h);
}

// Everything the Growth panel shows for one owned business: recent
// performance, every premises level with what it changes and its
// requirements, an estimate for the next level, and every fitting with what
// it adds and why it is locked (docs/GROWTH.md).
export function getGrowth(id) {
  const entry = getCatalogEntry(id);
  const rec = record(id);
  if (!entry || !rec) return null;
  const base = BUSINESSES[entry.playableDef] || null;
  const level = rec.level || 1;
  const owned = ownedFittings(id);
  const facts = businessFacts(id);
  const ledger = ledgerFor(id);
  const history = ledger?.history || [];
  const recent = history.slice(-7);
  const avg = k => (recent.length ? Math.round(recent.reduce((t, d) => t + (d[k] || 0), 0) / recent.length) : 0);
  const levels = growthPreview(entry, base, { level, owned });
  const now = levels.find(l => l.state === 'current') || null;
  const nextCheck = checkPremisesUpgrade(id);
  const withStatus = levels.map(l => {
    if (l.state === 'next') {
      return {
        ...l, check: nextCheck, estimate: now ? growthEstimate(history, now, l) : { enough: false },
        downtimeTicks: premisesDowntimeTicks(entry, level, l.level),
        newFittings: (entry.upgrades || []).filter(u => u.minLevel === l.level),
      };
    }
    if (l.state === 'later') return { ...l, requirements: checkRequirements(l.requires, facts) };
    return l;
  });
  const fittings = (entry.upgrades || []).map(u => ({
    upgrade: u,
    owned: owned.includes(u.id),
    check: checkUpgrade(id, u.id),
    adds: fittingFacts(entry, u.id),
  }));
  return {
    id,
    entry,
    level,
    maxLevel: premisesLevels(entry).length,
    premises: premisesLevel(entry, level),
    milestoneReached: milestoneReached(id, level + 1),
    performance: {
      days: recent.length,
      revenueCents: avg('revenueCents'),
      grossCents: avg('grossCents'),
      netCents: avg('netCents'),
      sales: avg('sales'),
      lostSales: avg('lostSales'),
      employees: staffOf(id).length,
      stations: getWorkstations(id),
    },
    levels: withStatus,
    fittings,
  };
}
