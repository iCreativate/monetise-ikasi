// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Automation
// ═══════════════════════════════════════════════════════════════
// Automation tiers bought once with in-game Rand (AUTOMATION in
// business-config.js). State lives in G.empire.automation and is saved with
// the empire. runAutomation() runs once after every day close and only uses
// the normal hire, order and service actions, so workstation capacity,
// equipment, premises level and cash checks all still apply on top of the
// player's daily limit and reserve (docs/AUTOMATION.md).

import { G } from './game.js';
import { AUTOMATION } from './business-config.js';
import {
  emptyAutomation, hasTier, checkTierPurchase, coveredBusinesses, dayAllowance, canAffordHire,
  demandForHire, serviceDue, noteVacancy, tierDef,
} from './automation-rules.js';
import {
  ownedBusinessIds, isOperational, staffOf, ledgerFor, logTransaction, empireFacts, getHiringStatus,
} from './empire.js';
import { getCatalogEntry, staffRoles } from './business-registry.js';
import { checkHire, hireStaff } from './ownership.js';
import { getBusinessDef, orderProduct, orderLimits } from './business.js';
import { stockStatus, lowStockProducts, toCents } from './inventory.js';
import { isFoodBusiness, foodDef, foodLedger, orderIngredients, ingredientLimits } from './food.js';
import { lowIngredients } from './kitchen.js';
import { equipmentList, serviceEquipment } from './equipment.js';
import { GAME_UI } from './ui-config.js';
import { formatMoney } from './format.js';
import { showToast } from './ui/toast.js';
import { requestSave } from './save-events.js';

const S = () => GAME_UI.strings.automation;
// Hiring reasons that will not clear by waiting for cash.
const STUCK = ['no_workstation', 'premises_level', 'needs_equipment', 'not_playable', 'not_owned_business'];

const fill = (t, vars) => t.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));

export function automationState() {
  if (!G.empire.automation) G.empire.automation = emptyAutomation();
  return G.empire.automation;
}

function purchaseFacts() {
  return {
    level: empireFacts().level,
    ownedCount: ownedBusinessIds().length,
    cashCents: toCents(G.money),
  };
}

export function checkAutomationPurchase() {
  return checkTierPurchase(automationState(), purchaseFacts());
}

// Pays for the next tier. It is not tied to one business, so it is in the
// empire log but in no business's books.
export function buyAutomationTier() {
  const check = checkAutomationPurchase();
  if (!check.ok) return check;
  const auto = automationState();
  G.money = (toCents(G.money) - check.costCents) / 100;
  auto.tier = check.n;
  logTransaction(null, 'automation', -check.costCents, check.tier.title);
  G.uiDirty = true;
  requestSave('automation');
  return { ok: true, tier: check.tier, costCents: check.costCents };
}

export function setAutomation(patch) {
  const auto = automationState();
  if (typeof patch.on === 'boolean') auto.on = patch.on;
  if (Number.isFinite(patch.budgetCents) && patch.budgetCents >= 0) auto.budgetCents = Math.round(patch.budgetCents);
  if (Number.isFinite(patch.reserveCents) && patch.reserveCents >= 0) auto.reserveCents = Math.round(patch.reserveCents);
  if (patch.branch === null || typeof patch.branch === 'string') auto.branch = patch.branch;
  G.uiDirty = true;
  requestSave('automation');
}

// Called when someone quits so Basic Staff Automation can fill the job
// (with someone else: the leaver's name is not reused for it).
export function recordVacancy(businessId, roleKey, name = null) {
  if (!businessId || !roleKey) return;
  noteVacancy(automationState(), businessId, roleKey, G.day, name);
}

export function getAutomationStatus() {
  const auto = automationState();
  const owned = ownedBusinessIds();
  return {
    tier: auto.tier,
    current: tierDef(auto.tier),
    tiers: AUTOMATION.tiers,
    next: checkAutomationPurchase(),
    on: auto.on,
    budgetCents: auto.budgetCents,
    reserveCents: auto.reserveCents,
    branch: auto.branch,
    multiBranch: hasTier(auto, 'multi_branch'),
    covered: coveredBusinesses(auto, owned, isOperational),
    owned,
    vacancies: auto.vacancies.length,
    last: auto.last,
  };
}

// ─── Daily run ─────────────────────────────────────────────

function wageCentsOf(check) {
  return toCents(check.def.staff[check.roleKey]?.dailyWage ?? check.role.wagePerDay ?? 0);
}

// One hire through the normal checks. Returns 'hired' | 'stuck' | 'held'.
function tryHire(run, id, roleKey, reasonKey, opts = {}) {
  const check = checkHire(id, roleKey, opts);
  if (!check.ok) return STUCK.includes(check.reason) ? 'stuck' : 'held';
  const wage = wageCentsOf(check);
  if (!canAffordHire(run.allowance, run.auto, toCents(G.money), wage)) {
    run.heldBack = true;
    return 'held';
  }
  const res = hireStaff(id, roleKey, opts);
  if (!res.ok) return 'held';
  run.allowance.leftCents -= wage;
  run.wagesCents += wage;
  run.actions.push({
    kind: 'hire', businessId: id,
    text: fill(S()[reasonKey], { name: res.agent.name, title: check.role.title.toLowerCase(), business: getCatalogEntry(id)?.name || id }),
  });
  return 'hired';
}

// Basic: refill jobs left by a quit, then any required job with no one in it.
function refillStaff(run, id) {
  const auto = run.auto;
  auto.vacancies = auto.vacancies.filter(v => {
    if (v.businessId !== id) return true;
    return tryHire(run, id, v.roleKey, 'refilled', { avoidNames: v.name ? [v.name] : [] }) === 'held';
  });
  const entry = getCatalogEntry(id);
  const staff = staffOf(id);
  for (const role of staffRoles(entry).filter(r => (r.minLevel || 1) <= 1 && !r.optional)) {
    if (staff.some(a => a.roleKey === role.role)) continue;
    tryHire(run, id, role.role, 'filled');
  }
}

// Smart: service equipment below the threshold, most worn first.
function serviceWorn(run, id) {
  const worn = equipmentList(id).filter(e => serviceDue(e.condition) && e.serviceCents > 0)
    .sort((a, b) => a.condition - b.condition);
  for (const e of worn) {
    if (e.serviceCents > run.allowance.leftCents) { run.heldBack = true; continue; }
    const res = serviceEquipment(id, e.id);
    if (!res.ok) continue;
    run.allowance.leftCents -= res.costCents;
    run.spentCents += res.costCents;
    run.actions.push({ kind: 'service', businessId: id, text: fill(S().serviced, { item: res.name, amount: res.amount }) });
  }
}

function orderWithin(run, unitCents, space, reorderQty, buy) {
  if (unitCents <= 0 || space <= 0) return null;
  const qty = Math.min(reorderQty, space, Math.floor(run.allowance.leftCents / unitCents));
  if (qty <= 0) { run.heldBack = true; return null; }
  const r = buy(qty);
  if (!r?.ok) return null;
  run.allowance.leftCents -= r.costCents;
  run.spentCents += r.costCents;
  return { qty, costCents: r.costCents };
}

// Smart: reorder what is low or out (not shelves a restocker can refill
// from the storeroom).
function restock(run, id) {
  let lines = 0, cents = 0;
  if (G.business?.businessId === id) {
    const def = getBusinessDef();
    for (const p of lowStockProducts(def, G.business)) {
      if (stockStatus(def, G.business, p.id) === 'shelf_empty') continue;
      const lim = orderLimits(p.id);
      const r = orderWithin(run, lim.unitCents, lim.space, p.reorderQty, q => orderProduct(p.id, q, { quiet: true }));
      if (r) { lines++; cents += r.costCents; }
    }
  } else if (isFoodBusiness(id)) {
    const def = foodDef(id);
    for (const gid of lowIngredients(def, foodLedger(id))) {
      const g = def.ingredients.find(x => x.id === gid);
      const lim = ingredientLimits(id, gid);
      const r = orderWithin(run, lim.unitCents, lim.space, g.reorderQty, q => orderIngredients(id, gid, q, { quiet: true }));
      if (r) { lines++; cents += r.costCents; }
    }
  }
  if (lines > 0) {
    run.actions.push({
      kind: 'stock', businessId: id,
      text: fill(S().restocked, { n: lines, business: getCatalogEntry(id)?.name || id, amount: formatMoney(cents / 100, { cents: true }) }),
    });
  }
}

// Advanced: one extra hire into a free workstation when demand and profit
// justify it. The role with the most free places is chosen.
function demandHire(run, id) {
  const L = ledgerFor(id);
  if (!L || !demandForHire(L.yesterday?.lostSales, L.history)) return;
  const open = getHiringStatus(id).filter(x => x.canHire).sort((a, b) => b.free - a.free);
  if (open.length) tryHire(run, id, open[0].role.role, 'demandHire');
}

export function runAutomation() {
  const auto = automationState();
  const ids = coveredBusinesses(auto, ownedBusinessIds(), isOperational);
  if (!ids.length) return null;
  const run = {
    auto, allowance: dayAllowance(auto, toCents(G.money)), actions: [], spentCents: 0, wagesCents: 0, heldBack: false,
  };
  if (hasTier(auto, 'basic_staff')) for (const id of ids) refillStaff(run, id);
  if (hasTier(auto, 'smart_operations')) {
    for (const id of ids) serviceWorn(run, id);
    for (const id of ids) restock(run, id);
  }
  if (hasTier(auto, 'advanced_business')) for (const id of ids) demandHire(run, id);
  auto.last = {
    day: G.day,
    businesses: ids,
    actions: run.actions.map(a => a.text),
    spentCents: run.spentCents,
    wagesCents: run.wagesCents,
    heldBack: run.heldBack ? run.allowance.limitedBy : null,
  };
  if (run.actions.length) {
    showToast(fill(S().toast, { n: run.actions.length, amount: formatMoney(run.spentCents / 100, { cents: true }) }), { kind: 'info' });
    requestSave('automation');
  }
  G.uiDirty = true;
  return auto.last;
}
