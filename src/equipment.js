// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Equipment condition, its effects and servicing
// ═══════════════════════════════════════════════════════════════
// Conditions live on the ownership record: G.empire.businesses[id]
// .condition { equipmentId: 0-100 } (saved; missing = 100). Rules are in
// maintenance.js. Equipment wears once per trading day, at day close, by
// that day's sales. A service is paid on the spot and booked to the
// business's ledger as maintenance, an operating cost (finance.js).

import { G } from './game.js';
import { GAME_UI } from './ui-config.js';
import { getCatalogEntry } from './business-registry.js';
import { getBusinessRecord, ownedBusinessIds, ownedFittings, ledgerFor, logTransaction, isOperational } from './empire.js';
import { wearOf, wearDay, conditionStatus, slowFactor, serviceCostCents, clampCondition } from './maintenance.js';
import { formatMoney } from './format.js';
import { showToast } from './ui/toast.js';
import { requestSave } from './save-events.js';

const S = () => GAME_UI.strings.equipment;
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => (k in v ? v[k] : `{${k}}`));

export function equipmentDef(id, equipmentId) {
  return getCatalogEntry(id)?.equipment?.find(e => e.id === equipmentId) || null;
}

function ownedEquipment(id) {
  return getBusinessRecord(id)?.equipment || [];
}

export function conditionOf(id, equipmentId) {
  return clampCondition(getBusinessRecord(id)?.condition?.[equipmentId]);
}

export function brokenEquipment(id) {
  return ownedEquipment(id).filter(e => conditionOf(id, e) <= 0);
}

// What the business can work with: owned equipment that is not broken,
// and its upgrades. Hiring still counts everything owned (ownedFittings).
export function workingFittings(id) {
  const broken = brokenEquipment(id);
  return broken.length ? ownedFittings(id).filter(f => !broken.includes(f)) : ownedFittings(id);
}

// How much slower `kind` work ('service' or 'cooking') runs: the worst
// worn item of that kind, among `only` when given.
export function slowFor(id, kind, only = null) {
  let worst = 1;
  for (const e of ownedEquipment(id)) {
    if (only && !only.includes(e)) continue;
    if (wearOf(equipmentDef(id, e)).slows !== kind) continue;
    worst = Math.max(worst, slowFactor(conditionOf(id, e)));
  }
  return worst;
}

// Cooking slowdown for an order: the equipment its items are made on.
export function cookingSlow(id, def, items) {
  const needs = new Set();
  for (const it of items) for (const e of def.menu.find(m => m.id === it.id)?.needs || []) needs.add(e);
  return needs.size ? slowFor(id, 'cooking', [...needs]) : 1;
}

// Every owned item: condition, status and what a service costs now.
export function equipmentList(id) {
  return ownedEquipment(id).map(e => {
    const def = equipmentDef(id, e);
    const wear = wearOf(def);
    const condition = conditionOf(id, e);
    return {
      id: e, name: def?.name || e, condition, status: conditionStatus(condition),
      serviceCents: serviceCostCents(condition, wear), wear, slow: slowFactor(condition),
    };
  });
}

function setCondition(id, equipmentId, value) {
  const rec = getBusinessRecord(id);
  if (!rec) return;
  if (!rec.condition) rec.condition = {};
  rec.condition[equipmentId] = Math.round(clampCondition(value) * 100) / 100;
}

// One trading day of wear for every open business, by its sales today.
// Called before the day's books close (live and while away).
export function wearAllEquipment() {
  for (const id of ownedBusinessIds()) {
    if (!isOperational(id)) continue;
    const sales = ledgerFor(id)?.today?.sales || 0;
    const name = getCatalogEntry(id)?.name || id;
    for (const e of ownedEquipment(id)) {
      const def = equipmentDef(id, e);
      const before = conditionOf(id, e);
      const after = wearDay(before, wearOf(def), sales);
      setCondition(id, e, after);
      const was = conditionStatus(before), now = conditionStatus(after);
      if (now !== was && now !== 'good') {
        showToast(fill(now === 'broken' ? S().brokeToast : S().wornToast, { item: def?.name || e, business: name }), { kind: now === 'broken' ? 'error' : 'warning' });
      }
    }
  }
  G.uiDirty = true;
}

export function checkService(id, equipmentId) {
  if (!ledgerFor(id) || !ownedEquipment(id).includes(equipmentId)) return { ok: false, reason: 'not_owned' };
  const costCents = serviceCostCents(conditionOf(id, equipmentId), wearOf(equipmentDef(id, equipmentId)));
  if (costCents <= 0) return { ok: false, reason: 'no_wear', costCents };
  const cash = Math.round(G.money * 100);
  if (cash < costCents) return { ok: false, reason: 'cant_afford', costCents, shortfall: (costCents - cash) / 100 };
  return { ok: true, costCents };
}

// Pays for a service now and restores the item to 100.
export function serviceEquipment(id, equipmentId) {
  const check = checkService(id, equipmentId);
  if (!check.ok) return check;
  const L = ledgerFor(id);
  const def = equipmentDef(id, equipmentId);
  G.money = (Math.round(G.money * 100) - check.costCents) / 100;
  for (const day of [L.today, L.lifetime]) day.maintenanceCents = (day.maintenanceCents || 0) + check.costCents;
  setCondition(id, equipmentId, 100);
  logTransaction(id, 'maintenance', -check.costCents, def?.name || equipmentId);
  G.uiDirty = true;
  requestSave('maintenance');
  return { ok: true, costCents: check.costCents, name: def?.name || equipmentId, amount: formatMoney(check.costCents / 100, { cents: true }) };
}
