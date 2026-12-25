// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Stock spoilage by batch (FIFO, pure rules)
// ═══════════════════════════════════════════════════════════════
// Perishable products and ingredients track deliveries as batches:
//   { qty, daysLeft, costCents }
// Oldest batches sit at the front of the array and are sold/used first.
// At day close (before the books close), daysLeft drops by 1; any batch
// reaching 0 spoils, is removed from stock, and its cost is booked to
// wasteCents and cogsCents so gross profit pays for it and stock
// reconciliation (held = bought - cogs) stays exact.

export function addBatch(batches, qty, shelfLifeDays, costCents) {
  if (!shelfLifeDays || qty <= 0) return batches;
  const last = batches[batches.length - 1];
  if (last && last.daysLeft === shelfLifeDays && last.costCents === costCents) {
    last.qty += qty;
  } else {
    batches.push({ qty, daysLeft: shelfLifeDays, costCents });
  }
  return batches;
}

// Removes `qty` units from the oldest batches first (FIFO).
export function consumeBatches(batches, qty, fallbackCostCents = 0) {
  if (!Array.isArray(batches) || batches.length === 0 || qty <= 0) {
    return { taken: 0, costCents: qty > 0 ? qty * fallbackCostCents : 0 };
  }
  let left = qty;
  let taken = 0;
  let costCents = 0;
  while (left > 0 && batches.length > 0) {
    const b = batches[0];
    const take = Math.min(left, b.qty);
    b.qty -= take;
    left -= take;
    taken += take;
    costCents += take * b.costCents;
    if (b.qty <= 0) batches.shift();
  }
  if (left > 0) costCents += left * fallbackCostCents;
  return { taken, costCents };
}

// Ages every batch by `days` and removes those that reach 0 daysLeft.
export function ageBatches(batches, days = 1) {
  if (!Array.isArray(batches) || batches.length === 0 || days <= 0) {
    return { expiredQty: 0, expiredCostCents: 0 };
  }
  let expiredQty = 0;
  let expiredCostCents = 0;
  const kept = [];
  for (const b of batches) {
    const next = b.daysLeft - days;
    if (next <= 0) {
      expiredQty += b.qty;
      expiredCostCents += b.qty * b.costCents;
    } else {
      kept.push({ qty: b.qty, daysLeft: next, costCents: b.costCents });
    }
  }
  batches.length = 0;
  batches.push(...kept);
  return { expiredQty, expiredCostCents };
}

// Ensures a perishable item's batches sum to `totalQty` (used on load/migration).
export function syncBatches(raw, totalQty, shelfLifeDays, fallbackCostCents) {
  if (!shelfLifeDays || totalQty <= 0) return [];
  const out = [];
  let sum = 0;
  if (Array.isArray(raw)) {
    for (const b of raw) {
      const q = Math.max(0, Math.floor(Number(b?.qty) || 0));
      const d = Math.max(1, Math.min(shelfLifeDays, Math.floor(Number(b?.daysLeft) || shelfLifeDays)));
      const c = Math.max(0, Math.round(Number(b?.costCents) || fallbackCostCents));
      if (q <= 0) continue;
      const take = Math.min(q, totalQty - sum);
      if (take > 0) { out.push({ qty: take, daysLeft: d, costCents: c }); sum += take; }
      if (sum >= totalQty) break;
    }
  }
  if (sum < totalQty) {
    addBatch(out, totalQty - sum, shelfLifeDays, fallbackCostCents);
  }
  return out;
}

export function expiringSoon(batches, withinDays = 1) {
  if (!Array.isArray(batches)) return 0;
  let total = 0;
  for (const b of batches) if (b.daysLeft <= withinDays) total += b.qty;
  return total;
}

// Ages all perishable products in a shop ledger and books expired stock as waste.
export function spoilLedger(def, ledger) {
  let units = 0;
  let costCents = 0;
  const items = [];
  for (const p of def.products) {
    if (!p.shelfLifeDays) continue;
    const s = ledger.products[p.id];
    if (!s || !Array.isArray(s.batches) || s.batches.length === 0) continue;
    const { expiredQty, expiredCostCents } = ageBatches(s.batches, 1);
    if (expiredQty <= 0) continue;
    // Remove expired units from shelf first (oldest stock is on display), then store.
    const fromShelf = Math.min(s.shelf, expiredQty);
    s.shelf -= fromShelf;
    const fromStore = Math.min(s.store, expiredQty - fromShelf);
    s.store -= fromStore;
    s.wasteUnits = (s.wasteUnits || 0) + expiredQty;
    s.wasteCents = (s.wasteCents || 0) + expiredCostCents;
    units += expiredQty;
    costCents += expiredCostCents;
    items.push({ id: p.id, name: p.name, qty: expiredQty, costCents: expiredCostCents });
  }
  if (costCents > 0) {
    for (const acc of [ledger.today, ledger.lifetime]) {
      acc.wasteCents = (acc.wasteCents || 0) + costCents;
      acc.cogsCents += costCents;
    }
  }
  return { units, costCents, items };
}

// Ages all perishable ingredients in a food ledger and books expired stock as waste.
export function spoilFoodLedger(def, ledger) {
  let units = 0;
  let costCents = 0;
  const items = [];
  for (const g of def.ingredients) {
    if (!g.shelfLifeDays) continue;
    const s = ledger.ingredients[g.id];
    if (!s || !Array.isArray(s.batches) || s.batches.length === 0) continue;
    const { expiredQty, expiredCostCents } = ageBatches(s.batches, 1);
    if (expiredQty <= 0) continue;
    s.store = Math.max(0, s.store - expiredQty);
    units += expiredQty;
    costCents += expiredCostCents;
    items.push({ id: g.id, name: g.name, qty: expiredQty, costCents: expiredCostCents });
  }
  if (costCents > 0) {
    for (const acc of [ledger.today, ledger.lifetime]) {
      acc.wasteCents = (acc.wasteCents || 0) + costCents;
      acc.cogsCents += costCents;
    }
  }
  return { units, costCents, items };
}
