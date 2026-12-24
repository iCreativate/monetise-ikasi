// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Selling stock and equipment back (runtime)
// ═══════════════════════════════════════════════════════════════
// Player actions on top of resale-rules.js. Every action checks first and
// returns the amount, so the UI can show it before the player agrees.
// Equipment is needed to trade: selling an item from an open business
// closes it until a new one is bought (ownership.js checkOpen).

import { G } from './game.js';
import { getCatalogEntry } from './business-registry.js';
import {
  getBusinessRecord, ledgerFor, resolveBusinessDef, logTransaction, isOperational,
} from './empire.js';
import { conditionOf, equipmentDef } from './equipment.js';
import { toCents, fromCents } from './inventory.js';
import {
  stockResaleCents, equipmentResaleCents, heldUnits, sellBackStock, recordCapitalReturn,
} from './resale-rules.js';
import { requestSave } from './save-events.js';

function defOf(id) {
  const entry = getCatalogEntry(id);
  return entry && getBusinessRecord(id) ? resolveBusinessDef(entry.playableDef) : null;
}

// Shop products or kitchen ingredients: [{ def, state }] for every item.
function stockItems(id) {
  const def = defOf(id);
  const ledger = ledgerFor(id);
  if (!def || !ledger) return [];
  const defs = ledger.kind === 'food' ? (def.allIngredients || def.ingredients || []) : (def.allProducts || def.products || []);
  const states = ledger.kind === 'food' ? ledger.ingredients : ledger.products;
  return defs.filter(d => states?.[d.id]).map(d => ({ def: d, state: states[d.id] }));
}

// Stock that can go back: held and does not spoil.
export function stockResaleList(id) {
  return stockItems(id)
    .filter(x => !x.def.shelfLifeDays && heldUnits(x.state) > 0)
    .map(x => {
      const units = heldUnits(x.state);
      return {
        id: x.def.id, name: x.def.name, units,
        costCents: x.state.avgCostCents * units, valueCents: stockResaleCents(x.state.avgCostCents, units),
      };
    });
}

// itemIds: the items to sell (all of each). reason: not_owned | nothing_to_sell
export function checkSellStock(id, itemIds) {
  if (!ledgerFor(id)) return { ok: false, reason: 'not_owned' };
  const items = stockResaleList(id).filter(x => itemIds.includes(x.id));
  if (!items.length) return { ok: false, reason: 'nothing_to_sell' };
  return {
    ok: true, items,
    valueCents: items.reduce((s, x) => s + x.valueCents, 0),
    costCents: items.reduce((s, x) => s + x.costCents, 0),
  };
}

export function sellStock(id, itemIds) {
  const check = checkSellStock(id, itemIds);
  if (!check.ok) return check;
  const ledger = ledgerFor(id);
  const states = ledger.kind === 'food' ? ledger.ingredients : ledger.products;
  let proceeds = 0, units = 0;
  for (const item of check.items) {
    const r = sellBackStock(ledger, states[item.id], item.units);
    if (!r.ok) continue;
    proceeds += r.proceedsCents;
    units += r.units;
  }
  G.money = fromCents(toCents(G.money) + proceeds);
  logTransaction(id, 'stock_sold_back', proceeds, `${units} units`);
  G.uiDirty = true;
  requestSave('stock_sold_back');
  return { ok: true, proceedsCents: proceeds, units, costCents: check.costCents };
}

// reason: not_owned | not_owned_equipment
export function checkSellEquipment(id, equipmentId) {
  const rec = getBusinessRecord(id);
  if (!rec || !ledgerFor(id)) return { ok: false, reason: 'not_owned' };
  if (!rec.equipment.includes(equipmentId)) return { ok: false, reason: 'not_owned_equipment' };
  const def = equipmentDef(id, equipmentId);
  const condition = conditionOf(id, equipmentId);
  return {
    ok: true,
    name: def?.name || equipmentId,
    priceCents: Math.round((def?.cost || 0) * 100),
    condition,
    valueCents: equipmentResaleCents(def?.cost || 0, condition),
    closes: isOperational(id),
  };
}

export function sellEquipment(id, equipmentId) {
  const check = checkSellEquipment(id, equipmentId);
  if (!check.ok) return check;
  const rec = getBusinessRecord(id);
  rec.equipment = rec.equipment.filter(e => e !== equipmentId);
  if (rec.condition) delete rec.condition[equipmentId];
  rec.costs.setupCents = Math.max(0, (rec.costs.setupCents || 0) - check.priceCents);
  recordCapitalReturn(ledgerFor(id), check.valueCents);
  G.money = fromCents(toCents(G.money) + check.valueCents);
  logTransaction(id, 'equipment_sold', check.valueCents, check.name);
  if (check.closes) {
    rec.status = 'closed';
    logTransaction(id, 'closed', 0);
  }
  G.uiDirty = true;
  requestSave('equipment_sold');
  return { ok: true, ...check };
}

// Equipment the business needs before it can trade again.
export function missingEquipment(id) {
  const rec = getBusinessRecord(id);
  if (!rec) return [];
  return (getCatalogEntry(id)?.equipment || []).filter(e => !rec.equipment.includes(e.id));
}
