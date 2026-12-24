// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — scenario helpers (dev tool, loaded by the page)
//  Used by tools/scenario-check.mjs through the local http server: set up
//  businesses, trade whole days with a seeded random stream (so two runs
//  differ only by the player's decision) and read the day report.
// ═══════════════════════════════════════════════════════════════

import { G } from '../src/game.js';
import * as O from '../src/ownership.js';
import * as B from '../src/business.js';
import * as E from '../src/empire.js';
import * as F from '../src/food.js';
import { getCatalogEntry } from '../src/business-registry.js';
import { simulationTick } from '../src/simulation.js';
import { lowStockProducts } from '../src/inventory.js';
import { getRoomInstances } from '../src/map.js';
import { dayReport } from '../src/day-report.js';
import { businessLines } from '../src/ui/game-panels/day-report-ui.js';

const realRandom = Math.random;

// A repeatable random stream (mulberry32) until restoreRandom().
export function seed(n) {
  let a = n >>> 0;
  Math.random = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function restoreRandom() {
  Math.random = realRandom;
}

// A spaza bought, equipped, staffed and open. emptyShare: share of the
// products left without stock (the rest get the suggested order).
export function openSpaza({ assistants = 1, emptyShare = 0, cash = 20000 } = {}) {
  G.gameSpeed = 0;
  G.money += cash;
  const entry = getCatalogEntry('spaza_shop');
  O.buyBusiness('spaza_shop');
  for (const e of entry.equipment) O.buyEquipment('spaza_shop', e.id);
  const low = lowStockProducts(B.getBusinessDef(), G.business);
  const empty = Math.floor(low.length * emptyShare);
  for (const p of low.slice(empty)) B.orderProduct(p.id, B.suggestedOrder(p.id), { quiet: true });
  for (let i = 0; i < assistants && O.checkHire('spaza_shop').ok; i++) O.hireStaff('spaza_shop');
  let open = O.openBusiness('spaza_shop');
  if (!open.ok && empty > 0) {
    // Opening needs a little of everything and the minimum stock value;
    // fill the stocked products' storerooms, and clear the token units after.
    for (const p of low.slice(empty)) B.orderProduct(p.id, B.orderLimits(p.id).maxQty, { quiet: true });
    for (const p of low.slice(0, empty)) B.orderProduct(p.id, 1, { quiet: true });
    open = O.openBusiness('spaza_shop');
    for (const p of low.slice(0, empty)) Object.assign(G.business.products[p.id], { shelf: 0, store: 0, batches: [] });
  }
  return open;
}

// A food or service business (Kota takeaway, barber shop) bought with its
// unlock skipped and, with `setup`, equipped, stocked, staffed and open.
export function buyOrderBusiness(id, { setup = true } = {}) {
  const entry = getCatalogEntry(id);
  G.world.plots[entry.location.plotId] = 'available';
  const unlock = entry.unlock;
  entry.unlock = {};
  const bought = O.buyBusiness(id);
  entry.unlock = unlock;
  if (!bought.ok || !setup) return bought;
  for (const e of entry.equipment) O.buyEquipment(id, e.id);
  F.restockLowIngredients(id);
  while (O.checkHire(id).ok && E.getSetup(id).steps.some(s => s.type === 'staff' && !s.done)) O.hireStaff(id);
  finishBuilders();
  return O.openBusiness(id);
}

export function buyKota(opts) {
  return buyOrderBusiness('kota_takeaway', opts);
}

// Builders on premises (a purchase or a level upgrade) work to the end.
export function finishBuilders() {
  for (let n = 0; n < 30000 && getRoomInstances().some(r => r.premisesOf && r.constructionProgress < 1); n++) simulationTick(4);
  return !getRoomInstances().some(r => r.premisesOf && r.constructionProgress < 1);
}

// Trades to the end of the current day, then n - 1 more whole days. Pins
// reputation when given; eachDay(G) runs at the start of every day and
// eachTick(G) before every tick. Returns the day report after each close.
export function tradeDays(n, { reputation = null, eachDay = null, eachTick = null, seedWith = null } = {}) {
  if (seedWith != null) seed(seedWith);
  const reports = [];
  try {
    for (let d = 0; d < n; d++) {
      const day = G.day;
      if (eachDay) eachDay(G);
      for (let i = 0; i < 8000 && G.day === day; i++) {
        if (reputation != null) G.reputation = reputation;
        if (eachTick) eachTick(G);
        simulationTick(1);
      }
      reports.push(dayReport());
    }
  } finally {
    if (seedWith != null) restoreRandom();
  }
  return reports;
}

// What a player keeping the spaza stocked does each morning.
export function restockSpaza() {
  for (const p of lowStockProducts(B.getBusinessDef(), G.business)) B.orderProduct(p.id, B.suggestedOrder(p.id), { quiet: true });
}

// One business's row from a day report, with its lines as shown.
export function rowOf(report, id) {
  const row = report?.rows.find(r => r.id === id);
  return row ? { ...row.report, status: row.status, lines: businessLines(row).map(l => l.text) } : null;
}

// Notices are trimmed to the newest few, so they are followed by id.
export function noticeMark() {
  return (G.notices?.nextId || 1) - 1;
}

export function noticesSince(mark) {
  return (G.notices?.items || []).filter(n => n.id > mark).map(n => n.text);
}
