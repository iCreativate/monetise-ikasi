// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Buying, setting up and opening a business
// ═══════════════════════════════════════════════════════════════
// Player actions on the business portfolio. The rules are pure functions
// in business-registry.js; ownership state is in G.empire (empire.js); the
// spaza's trading ledger is G.business (business.js) and a food business's
// is G.ledgers[id] (food.js). Every action checks
// first and only then pays, so cash never goes below zero here.
//
// Lifecycle: available → bought (record status 'setup': purchased, then
// under setup as steps are done, then ready to open) → operational ⇄ closed.

import { G } from './game.js';
import {
  getCatalogEntry, businessPurchaseCheck, equipmentCheck, checkRequirements, nextCharacterFor,
} from './business-registry.js';
import {
  empireFacts, ownsBusiness, getBusinessRecord, plotStatus, plotDef, newBusinessRecord,
  emptyEmpire, logTransaction, getSetup, getBusinessStatus, resolveBusinessDef, checkPremisesUpgrade,
  getHiringStatus, ledgerFor,
} from './empire.js';
import { createBusinessLedger, hireAssistant, hasStaffRole } from './business.js';
import { createFoodBusiness, hireFoodStaff } from './food.js';
import { getActivePlan } from './floorplan.js';
import { syncPremisesLayout, ensurePremises, getPremisesRoom, staffArrivalPoint } from './world.js';
import { requestSave } from './save-events.js';
import { setPrice } from './pricing.js';

// Everything the purchase sheet needs to explain whether a business can be bought.
export function checkBusinessPurchase(id) {
  const entry = getCatalogEntry(id);
  if (!entry) return { ok: false, reason: 'unknown' };
  const facts = empireFacts();
  const plotId = entry.location?.plotId;
  return businessPurchaseCheck(entry, {
    owned: ownsBusiness(id),
    plot: plotDef(plotId),
    plotStatus: plotStatus(plotId),
    requirementsMet: checkRequirements(entry.unlock, facts).met,
    money: G.money,
  });
}

// Pays for the premises and registers the player as owner. The business
// starts empty: no equipment, stock or staff.
export function buyBusiness(id) {
  const check = checkBusinessPurchase(id);
  if (!check.ok) return check;
  const entry = getCatalogEntry(id);
  const def = resolveBusinessDef(entry.playableDef);
  // Shops share the one shop ledger (G.business); food businesses have their own.
  const food = def?.model === 'food';
  if (!def || (!food && G.business && G.business.businessId !== def.id)) return { ok: false, reason: 'not_playable' };

  if (!G.empire) G.empire = emptyEmpire();
  const plotId = entry.location.plotId;
  const plotBefore = G.world.plots[plotId];
  G.world.plots[plotId] = 'owned';
  G.empire.businesses[id] = newBusinessRecord(plotId, Math.round(check.price * 100));
  if (food) {
    createFoodBusiness(id, def);
    // The premises layout comes from the business record, so it is placed
    // after the record exists and undone (unpaid) if the site is blocked.
    if (!ensurePremises(id)) {
      delete G.empire.businesses[id];
      delete G.ledgers[id];
      G.world.plots[plotId] = plotBefore;
      return { ok: false, reason: 'premises_blocked' };
    }
  } else {
    createBusinessLedger(def);
  }
  G.money -= check.price;
  logTransaction(id, 'purchase', -check.price * 100, entry.name);
  G.uiDirty = true;
  requestSave('business_purchase');
  return { ok: true, price: check.price };
}

export function checkEquipmentPurchase(id, equipmentId) {
  const rec = getBusinessRecord(id);
  return equipmentCheck(getCatalogEntry(id), equipmentId, {
    ownsBusiness: !!rec,
    bought: rec?.equipment || [],
    money: G.money,
  });
}

export function buyEquipment(id, equipmentId) {
  const check = checkEquipmentPurchase(id, equipmentId);
  if (!check.ok) return check;
  const rec = getBusinessRecord(id);
  G.money -= check.equipment.cost;
  rec.equipment.push(equipmentId);
  rec.costs.setupCents += Math.round(check.equipment.cost * 100);
  logTransaction(id, 'equipment', -check.equipment.cost * 100, check.equipment.name);
  G.uiDirty = true;
  requestSave('equipment');
  return { ok: true, equipment: check.equipment };
}

// roleKey: a role in the business's staff (food businesses); by default the
// first role that can be filled. characterId: who would be hired.
// reason: not_owned_business | not_playable | hired | premises_level | needs_equipment | character_in_use
export function checkHire(id, roleKey = null) {
  if (!ownsBusiness(id)) return { ok: false, reason: 'not_owned_business' };
  const def = resolveBusinessDef(getCatalogEntry(id)?.playableDef);
  if (def?.staff) {
    const slots = getHiringStatus(id);
    const slot = roleKey ? slots.find(x => x.role.role === roleKey) : slots.find(x => x.canHire);
    if (!slot) return { ok: false, reason: roleKey ? 'not_playable' : 'hired' };
    if (!def.staff[slot.role.role]) return { ok: false, reason: 'not_playable' };
    if (!slot.canHire) return { ok: false, reason: slot.reason === 'full' ? 'hired' : slot.reason, missing: slot.missing };
    const used = new Set(G.agents.filter(a => a.businessId === id).map(a => a.characterId).filter(Boolean));
    return { ok: true, def, roleKey: slot.role.role, characterId: nextCharacterFor(slot.role, def, used) };
  }
  if (!def?.assistant) return { ok: false, reason: 'not_playable' };
  if (hasStaffRole(def.assistant.roleKey)) return { ok: false, reason: 'hired' };
  return { ok: true, def };
}

// Wages are paid at the end of each day from the day they are hired.
export function hireStaff(id, roleKey = null) {
  const check = checkHire(id, roleKey);
  if (!check.ok) return check;
  const lp = getActivePlan()?.lobbyPos || { x: 10, y: 18 };
  const spawn = { x: lp.x + 3, y: lp.y + 1 };
  // Food staff arrive on the pavement outside their own premises and walk in.
  const arrival = check.roleKey && staffArrivalPoint(id, check.def.staffArrivalSteps || 0);
  const agent = check.roleKey
    ? hireFoodStaff(id, check.def, check.roleKey, arrival || spawn, check.characterId)
    : hireAssistant(check.def, spawn);
  logTransaction(id, 'hire', 0, agent.name);
  G.uiDirty = true;
  requestSave('hire');
  return { ok: true, agent };
}

// reason: not_owned_business | not_ready | open
export function checkOpen(id) {
  const status = getBusinessStatus(id);
  if (status === 'available') return { ok: false, reason: 'not_owned_business' };
  if (status === 'operational') return { ok: false, reason: 'open' };
  if (status === 'closed') return { ok: true };
  if (status !== 'ready_to_open') return { ok: false, reason: 'not_ready', setup: getSetup(id) };
  return { ok: true };
}

// First opening, or reopening after a temporary closure.
export function openBusiness(id) {
  const check = checkOpen(id);
  if (!check.ok) return check;
  const rec = getBusinessRecord(id);
  const first = rec.openedDay == null;
  rec.status = 'operational';
  if (first) rec.openedDay = G.day;
  logTransaction(id, first ? 'opened' : 'reopened', 0);
  G.uiDirty = true;
  requestSave('business_open');
  return { ok: true, first };
}

// The next premises level: pays for it and rebuilds the shop on its new
// footprint. Customers stay away while the builders work (the room's
// construction time); stock, staff and the till carry over.
export function upgradePremises(id) {
  const check = checkPremisesUpgrade(id);
  if (!check.ok) return check;
  const rec = getBusinessRecord(id);
  G.money -= check.next.cost;
  rec.level = check.next.level;
  rec.costs.premisesCents = (rec.costs.premisesCents || 0) + Math.round(check.next.cost * 100);
  logTransaction(id, 'premises', -check.next.cost * 100, check.next.title);
  syncPremisesLayout(id, { renovate: true });
  G.uiDirty = true;
  requestSave('premises');
  return { ok: true, premises: check.next };
}

// Temporarily closed: no customers and no sales; wages and rent still run.
export function closeBusiness(id) {
  const rec = getBusinessRecord(id);
  if (!rec || rec.status !== 'operational') return { ok: false, reason: 'not_open' };
  rec.status = 'closed';
  logTransaction(id, 'closed', 0);
  G.uiDirty = true;
  requestSave('business_close');
  return { ok: true };
}

// The price an owned business charges for one product or menu item, in
// cents, kept within PRICING's range. Takes effect for the next customer.
export function setItemPrice(id, itemId, priceCents) {
  const entry = getCatalogEntry(id);
  const def = entry && getBusinessRecord(id) ? resolveBusinessDef(entry.playableDef) : null;
  const ledger = def ? ledgerFor(id) : null;
  if (!ledger) return { ok: false, reason: 'not_owned' };
  const item = (def.products || def.menu || []).find(x => x.id === itemId);
  if (!item) return { ok: false, reason: 'unknown_item' };
  const r = setPrice(ledger, item, priceCents);
  if (r.ok) {
    G.uiDirty = true;
    requestSave('price');
  }
  return r;
}
