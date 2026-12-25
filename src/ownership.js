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
  getCatalogEntry, businessPurchaseCheck, equipmentCheck, checkRequirements, nextHire, hiringSlots, isOrderModel,
} from './business-registry.js';
import {
  empireFacts, ownsBusiness, getBusinessRecord, plotStatus, plotDef, newBusinessRecord,
  emptyEmpire, logTransaction, getSetup, getBusinessStatus, resolveBusinessDef, checkPremisesUpgrade,
  getHiringStatus, ledgerFor, staffOf, premisesLevelOf, ownedFittings,
} from './empire.js';
import { createBusinessLedger, hireRoleStaff, removeStaff } from './business.js';
import { createFoodBusiness } from './food.js';
import { WORKFORCE } from './business-config.js';
import { AGENT_ROLES } from './config.js';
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
  // Shops share the one shop ledger (G.business); food and service businesses have their own.
  const food = isOrderModel(def?.model);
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

// roleKey: a role in the business's staff; by default the first role that
// can be filled. who: { characterId, name } of the person who would be hired.
// reason: not_owned_business | not_playable | full | premises_level | needs_equipment | no_workstation
// avoidNames: names not to give the new hire (for example someone who just quit).
export function checkHire(id, roleKey = null, { avoidNames = [] } = {}) {
  if (!ownsBusiness(id)) return { ok: false, reason: 'not_owned_business' };
  const def = resolveBusinessDef(getCatalogEntry(id)?.playableDef);
  if (!def?.staff) return { ok: false, reason: 'not_playable' };
  const slots = getHiringStatus(id);
  const slot = roleKey ? slots.find(x => x.role.role === roleKey) : slots.find(x => x.canHire);
  if (!slot) return { ok: false, reason: roleKey ? 'not_playable' : 'full' };
  if (!slot.canHire) return { ok: false, reason: slot.reason, missing: slot.missing, blockedBy: slot.blockedBy };
  const who = nextHire(slot.role, def, staffOf(id), {
    fallbackNames: WORKFORCE.staffNames, takenNames: [...allStaff().map(a => a.name), ...avoidNames],
  });
  if (!who) return { ok: false, reason: 'not_playable' };
  return { ok: true, def, role: slot.role, roleKey: slot.role.role, who };
}

function allStaff() {
  return G.agents.filter(a => a.roleKey !== 'ceo');
}

// Where a new or moved employee appears: food staff on the pavement outside
// their own premises (they walk in), shop staff at the lobby.
function arrivalFor(id, def) {
  const lp = getActivePlan()?.lobbyPos || { x: 10, y: 18 };
  const spawn = { x: lp.x + 3, y: lp.y + 1 };
  return (isOrderModel(def.model) && staffArrivalPoint(id, def.staffArrivalSteps || 0)) || spawn;
}

// Wages are paid at the end of each day from the day they are hired.
export function hireStaff(id, roleKey = null, opts = {}) {
  const check = checkHire(id, roleKey, opts);
  if (!check.ok) return check;
  const agent = hireRoleStaff(id, check.def, check.roleKey, arrivalFor(id, check.def), check.who);
  logTransaction(id, 'hire', 0, `${agent.name} (${check.role.title})`);
  G.uiDirty = true;
  requestSave('hire');
  return { ok: true, agent, role: check.role };
}

function findStaff(agentId) {
  return allStaff().find(a => a.id === agentId) || null;
}

// Lets someone go: they leave at once and are not paid for the day.
// reason: not_found
export function dismissStaff(agentId) {
  const agent = findStaff(agentId);
  if (!agent) return { ok: false, reason: 'not_found' };
  const businessId = agent.businessId || G.business?.businessId || null;
  removeStaff(agent);
  logTransaction(businessId, 'dismiss', 0, agent.name);
  requestSave('dismiss');
  return { ok: true, agent };
}

// Whether an employee can move to a role at a business (their own or
// another). Their own place does not count against the new role's
// workstations. reason: not_found | not_owned_business | same_role, or a
// hiring reason (not_playable | premises_level | needs_equipment | no_workstation)
export function checkReassign(agentId, toBusinessId, roleKey) {
  const agent = findStaff(agentId);
  if (!agent) return { ok: false, reason: 'not_found' };
  if (!ownsBusiness(toBusinessId)) return { ok: false, reason: 'not_owned_business' };
  const fromId = agent.businessId || G.business?.businessId;
  if (fromId === toBusinessId && agent.roleKey === roleKey) return { ok: false, reason: 'same_role' };
  const entry = getCatalogEntry(toBusinessId);
  const def = resolveBusinessDef(entry?.playableDef);
  if (!def?.staff?.[roleKey]) return { ok: false, reason: 'not_playable' };
  const others = staffOf(toBusinessId).filter(a => a !== agent);
  const slot = hiringSlots(entry, def, others.map(a => ({ roleKey: a.roleKey })), {
    level: premisesLevelOf(toBusinessId), owned: ownedFittings(toBusinessId),
  }).find(x => x.role.role === roleKey);
  if (!slot) return { ok: false, reason: 'not_playable' };
  if (!slot.canHire) return { ok: false, reason: slot.reason, missing: slot.missing, blockedBy: slot.blockedBy };
  // They keep their face where the new role can use it; otherwise they
  // take the new role's art (the role's own character or its cast).
  const s = def.staff[roleKey];
  const art = s.cast ? s.cast.map(c => c.characterId) : [slot.role.characterId || s.characterId];
  const characterId = art.includes(agent.characterId)
    ? agent.characterId
    : nextHire(slot.role, def, others, { fallbackNames: [agent.name] })?.characterId;
  if (!characterId) return { ok: false, reason: 'not_playable' };
  return { ok: true, agent, def, role: slot.role, characterId, fromId };
}

// Moves an employee to another role, here or at another owned business.
// They walk over from where the business's new staff arrive and are paid
// the new role's wage from today's close.
export function reassignStaff(agentId, toBusinessId, roleKey) {
  const check = checkReassign(agentId, toBusinessId, roleKey);
  if (!check.ok) return check;
  const { agent, def } = check;
  const s = def.staff[roleKey];
  agent._servingVisitor = null;
  agent.roleKey = roleKey;
  agent.role = AGENT_ROLES[roleKey];
  agent.characterId = check.characterId;
  agent.salary = s.dailyWage;
  agent.businessId = toBusinessId;
  agent.stationRoom = s.stationRoom || null;
  agent.station = s.station || null;
  agent.posted = false;
  agent.toPost = false;
  agent.path = [];
  agent.pathIdx = 0;
  agent.state = 'idle';
  const at = arrivalFor(toBusinessId, def);
  agent.x = at.x;
  agent.y = at.y;
  if (agent.stationRoom) agent.returnToStation();
  logTransaction(toBusinessId, 'reassign', 0, `${agent.name} (${check.role.title})`);
  G.uiDirty = true;
  requestSave('reassign');
  return { ok: true, agent, role: check.role };
}

// reason: not_owned_business | not_ready | open | arrears | needs_equipment (sold back)
export function checkOpen(id) {
  const status = getBusinessStatus(id);
  if (status === 'available') return { ok: false, reason: 'not_owned_business' };
  if (status === 'operational') return { ok: false, reason: 'open' };
  if (status === 'closed' && getBusinessRecord(id)?.closedFor === 'arrears') return { ok: false, reason: 'arrears' };
  if (status === 'closed') {
    const missing = getSetup(id)?.steps.filter(s => s.type === 'equipment' && !s.done) || [];
    return missing.length ? { ok: false, reason: 'needs_equipment', missing } : { ok: true };
  }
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
