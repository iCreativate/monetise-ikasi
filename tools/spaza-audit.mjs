// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — spaza profitability audit (dev tool, Node, no deps)
//  Plays a fresh spaza in headless Chrome under one buying style and
//  prints each closed day's real books: takings, cost of sales (waste
//  included), waste, every running cost, net, stock bought, delivery fees
//  and the orders placed, plus cash moved against the books.
//    node tools/spaza-audit.mjs [--days 8] [--mode instant|deliveries|auto]
//                               [--level 1] [--staff shop_assistant,...] [--budget 1000]
//    instant     the inventory panel's Buy each morning (no fee)
//    deliveries  the Deliveries panel each morning, one order per supplier
//    auto        Daily Auto-Stock (procurement.js) within --budget rands (1000)
//  docs/balance.md has the audit this was written for.
//  Needs Google Chrome and python3.
// ═══════════════════════════════════════════════════════════════

import { startBrowser } from './cdp.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const DAYS = Number(arg('days', 8));
const MODE = arg('mode', 'instant');
const LEVEL = Number(arg('level', 1));
const STAFF = arg('staff', 'shop_assistant').split(',');
const BUDGET = Number(arg('budget', 1000));

const b = await startBrowser({ name: 'spaza-audit' });
await b.fresh();

const setup = await b.run(async (level, staff, mode, budget) => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const B = await import('/src/business.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const { simulationTick } = await import('/src/simulation.js');
  const { getRoomInstances } = await import('/src/map.js');
  G.gameSpeed = 0;
  const out = { injected: 0 };
  out.buy = O.buyBusiness('spaza_shop').ok;
  for (const e of getCatalogEntry('spaza_shop').equipment) O.buyEquipment('spaza_shop', e.id);
  for (const p of B.getBusinessDef().products) B.orderProduct(p.id, p.reorderQty, { quiet: true });
  out.hire = [O.hireStaff('spaza_shop', staff[0]).ok];
  out.open = O.openBusiness('spaza_shop').ok;
  if (level >= 2) {
    const M = await import('/src/milestones.js');
    G.money += 40000; out.injected += 40000;
    for (let l = 2; l <= level; l++) {
      M.recordMilestone('spaza_shop', l, { quiet: true });
      out.level = O.upgradePremises('spaza_shop').ok;
      for (let n = 0; n < 30000 && getRoomInstances().some(r => r.premisesOf && r.constructionProgress < 1); n++) simulationTick(4);
    }
    for (const p of B.getBusinessDef().products) {
      const s = G.business.products[p.id];
      if (s.shelf + s.store === 0) B.orderProduct(p.id, p.reorderQty, { quiet: true });
    }
  }
  for (const r of staff.slice(1)) out.hire.push(O.hireStaff('spaza_shop', r).ok || O.hireStaff('spaza_shop', r).reason);
  if (mode === 'auto') {
    const P = await import('/src/procurement.js');
    P.setAutoStock('spaza_shop', { on: true, budgetCents: budget * 100 });
  }
  out.cash = Math.round(G.money);
  return out;
}, LEVEL, STAFF, MODE, BUDGET);
console.log('setup', JSON.stringify(setup));

const rows = [];
for (let d = 0; d < DAYS; d++) {
  const row = await b.run(async (mode) => {
    const { G } = await import('/src/game.js');
    const { simulationTick } = await import('/src/simulation.js');
    const B = await import('/src/business.js');
    const P = await import('/src/procurement.js');
    const { suppliersFor } = await import('/src/procurement-rules.js');
    const { inventoryValueCents } = await import('/src/inventory.js');
    G.gameSpeed = 0;
    const def = B.getBusinessDef();
    const drift = window.__cashMark != null ? G.money - window.__cashMark : 0;
    const startDay = G.day;
    const cashBefore = Math.round((G.money - drift) * 100);
    const stockBefore = inventoryValueCents(def, G.business);
    const state = P.procurementState();
    const idBefore = state.nextId;
    if (mode === 'instant') {
      for (const p of def.products) {
        const s = G.business.products[p.id];
        if (s.shelf + s.store <= Math.ceil(p.reorderQty / 2)) B.orderProduct(p.id, B.suggestedOrder(p.id), { quiet: true });
      }
    } else if (mode === 'deliveries') {
      const groups = {};
      for (const it of P.getProcurementView('spaza_shop').items) {
        if (it.held > it.setting.min || it.pending > 0 || it.orderQty <= 0) continue;
        (groups[suppliersFor('spaza_shop', it.id)[0]] ||= []).push({ itemId: it.id, qty: it.orderQty });
      }
      for (const [sup, lines] of Object.entries(groups)) P.placeOrder('spaza_shop', sup, lines, { quiet: true });
    }
    for (let i = 0; i < 3000 && G.day === startDay && !G.gameOver; i++) simulationTick(4);
    const all = [...state.orders, ...state.history].filter(o => o.id >= idBefore && o.businessId === 'spaza_shop');
    const y = G.business.yesterday || {};
    window.__cashMark = G.money;
    return {
      day: startDay,
      revenue: y.revenueCents, cogs: y.cogsCents, waste: y.wasteCents || 0, gross: y.grossCents,
      wages: y.costs?.wagesCents, rent: y.costs?.rentCents, utilities: y.costs?.utilitiesCents,
      upkeep: y.costs?.upkeepCents, maintenance: y.costs?.maintenanceCents, expenses: y.expensesCents, net: y.netCents,
      purchases: y.purchasesCents, fees: all.reduce((s, o) => s + o.feeCents, 0), orders: all.length,
      paid: y.sales, lost: y.lostSales,
      cashMoved: Math.round(G.money * 100) - cashBefore,
      stockChange: inventoryValueCents(def, G.business) - stockBefore,
      unpaid: G.business.today?.unpaid || y.unpaid || null,
    };
  }, MODE);
  rows.push(row);
  const r = v => `R${((v || 0) / 100).toFixed(0)}`;
  // Cash moved should equal net + running costs not paid - stock bought + cost of stock sold... checked as:
  // cash moved = revenue - running costs - stock bought, and net = revenue - cogs - running costs.
  const cashBook = row.revenue - row.expenses - row.purchases;
  console.log(`day ${row.day}  sold ${row.paid} (lost ${row.lost})  rev ${r(row.revenue)}  cogs ${r(row.cogs)} (waste ${r(row.waste)})  gross ${r(row.gross)}`
    + `  wages ${r(row.wages)} rent ${r(row.rent)} util ${r(row.utilities)} upkeep ${r(row.upkeep)} maint ${r(row.maintenance)}`
    + `  NET ${r(row.net)}  | bought ${r(row.purchases)} fees ${r(row.fees)} in ${row.orders} orders  cash ${r(row.cashMoved)} (books ${r(cashBook)})`);
}

const sum = k => rows.reduce((s, x) => s + (x[k] || 0), 0);
const avg = k => `R${(sum(k) / rows.length / 100).toFixed(0)}`;
console.log(`\naverage/day  rev ${avg('revenue')}  cogs ${avg('cogs')}  waste ${avg('waste')}  gross ${avg('gross')}  running costs ${avg('expenses')}  NET ${avg('net')}`
  + `  | bought ${avg('purchases')}  fees ${avg('fees')}  orders ${(sum('orders') / rows.length).toFixed(1)}  cash ${avg('cashMoved')}`);
console.log(b.errors.length ? `console errors: ${b.errors.slice(0, 3).join(' | ')}` : 'no console errors');
await b.shutdown(0);
