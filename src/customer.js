// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Customer shopping decisions
//  Pure functions: no G, no DOM. A profile says what a customer
//  likes, how much money they carry and how patient they are; the
//  ledger says what is on the shelf. business.js wires these to the
//  visitor NPCs; tools/customer-test.mjs runs them in Node.
// ═══════════════════════════════════════════════════════════════

import { toCents } from './inventory.js';
import { priceCents, acceptChance } from './pricing.js';

function weightedIndex(weights, rng) {
  let total = 0;
  for (const w of weights) total += w;
  if (total <= 0) return -1;
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}

function randInt(min, max, rng) {
  return min + Math.floor(rng() * (max - min + 1));
}

// Next arrival. Characters not on the map come first; only when every one
// is out does a second copy appear, up to maxSame per character.
// activeCounts: Map characterId -> NPCs on the map. `usable(id)` lets the
// caller reject characters whose art is missing.
export function pickCustomerProfile(roster, activeCounts, rng = Math.random, usable = () => true, maxSame = 1) {
  const ok = roster.filter(p => usable(p.characterId));
  for (let copies = 0; copies < maxSame; copies++) {
    const free = ok.filter(p => (activeCounts.get(p.characterId) || 0) <= copies);
    const i = weightedIndex(free.map(p => p.weight || 1), rng);
    if (i >= 0) return free[i];
  }
  return null;
}

// mult: a premises level whose customers have more to spend (budgetMult).
export function rollBudgetCents(profile, rng = Math.random, mult = 1) {
  const [min, max] = profile.budget;
  // Whole rands: nobody carries R37.41 to the spaza.
  return toCents(Math.round(randInt(Math.round(min), Math.round(max), rng) * mult));
}

// Wish list, best-liked first. Weight = product demand x the profile's liking.
export function chooseWants(def, profile, rng = Math.random) {
  const [minItems, maxItems] = profile.items || [def.customers.minItems, def.customers.maxItems];
  const count = randInt(minItems, maxItems, rng);
  const likes = profile.likes || {};
  const others = profile.others ?? 1;
  const pool = def.products.map(p => ({ p, w: p.demand * (likes[p.id] ?? others) }));
  const wants = [];
  while (wants.length < count && pool.length > 0) {
    const i = weightedIndex(pool.map(e => e.w), rng);
    if (i < 0) break;
    const { p } = pool.splice(i, 1)[0];
    // roll: how far this customer will go above the list price for it (pricing.js).
    wants.push({ id: p.id, qty: randInt(1, p.maxPerBasket, rng), roll: rng() });
  }
  return wants;
}

// What the customer can actually take home: never more than the shelf
// holds, never more than the money in their pocket, and nothing priced
// above what they will pay for it (`roll`, pricing.js). Wants are filled
// in order, so the best-liked items get the money first.
export function fillBasket(def, ledger, wants, budgetCents) {
  const basket = [];
  const outOfStock = [];
  const unaffordable = [];
  let totalCents = 0;
  for (const w of wants) {
    const p = def.products.find(x => x.id === w.id);
    const shelf = ledger.products[w.id]?.shelf || 0;
    if (!p || shelf <= 0) { outOfStock.push(w.id); continue; }
    if (w.roll != null && w.roll >= acceptChance(def, p, ledger)) { unaffordable.push(w.id); continue; }
    const price = priceCents(p, ledger);
    let qty = Math.min(w.qty, shelf);
    while (qty > 0 && totalCents + price * qty > budgetCents) qty--;
    if (qty <= 0) { unaffordable.push(w.id); continue; }
    basket.push({ id: w.id, qty });
    totalCents += price * qty;
  }
  return { basket, outOfStock, unaffordable, totalCents };
}

// Decision at the shelf. reason: 'nothing' (none of it in stock),
// 'too_dear' (in stock but over budget), 'just_looking', 'walk_out'
// (some of it missing, so they take their money elsewhere), or null = buy.
export function decideAtShelf(def, ledger, wants, budgetCents, rng = Math.random) {
  const c = def.customers;
  const fill = fillBasket(def, ledger, wants, budgetCents);
  let reason = null;
  if (fill.basket.length === 0) {
    reason = fill.outOfStock.length >= wants.length ? 'nothing' : 'too_dear';
  } else if (rng() < c.justLookingChance) {
    reason = 'just_looking';
  } else if (fill.outOfStock.length > 0 && rng() < c.missingWalkOutChance) {
    reason = 'walk_out';
  }
  return { ...fill, buy: reason === null, reason };
}

// Trim a basket to the shelf as it is now (another customer may have taken
// the last loaf between the shelf and the till). Never adds anything.
export function trimToShelf(ledger, basket) {
  const out = [];
  for (const it of basket) {
    const qty = Math.min(it.qty, ledger.products[it.id]?.shelf || 0);
    if (qty > 0) out.push({ id: it.id, qty });
  }
  return out;
}

export function basketTotalCents(def, basket, ledger = null) {
  let total = 0;
  for (const it of basket) {
    const p = def.products.find(x => x.id === it.id);
    if (p) total += priceCents(p, ledger) * it.qty;
  }
  return total;
}
