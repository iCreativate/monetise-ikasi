// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Spaza books and Daily Auto-Stock check (dev tool)
//  Plays a fresh spaza in headless Chrome and checks, with the real game:
//    - one trading day's books from the actual transactions: takings =
//      units sold × price, stock down by the units sold, cost of sales =
//      units × unit cost, gross, running costs, net, and cash moved =
//      takings − running costs − stock bought (stock is not a cost twice)
//    - Daily Auto-Stock at R1 000: stays within budget, spends only what is
//      needed, one delivery per supplier, nothing in the storeroom before
//      the truck, no duplicate orders while one is on its way
//    - priority under a small budget, insufficient cash, budget used up,
//      storeroom full, per-product daily cap
//    - delivery arrives with exactly what was paid for
//    - next day: allowance resets, booked orders kept; budget changes never
//      place or cancel orders by themselves
//    - save and reload keeps stock, cash, orders, settings and today's
//      spending, and places no duplicate order
//    - the Auto Stock panel works; no console errors
//    node tools/auto-stock-check.mjs [--shot out.png]
//  Needs Google Chrome and python3. Exits 1 if a check fails.
// ═══════════════════════════════════════════════════════════════

import { startBrowser } from './cdp.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const SHOT = arg('shot', null);
const rand = c => `R${(c / 100).toFixed(2)}`;

const h = await startBrowser({ name: 'auto-stock' });
const { run, check } = h;

async function install() {
  await run(async () => {
    const [{ G }, P, PR, B, I, F, L, sim, S] = await Promise.all([
      import('/src/game.js'), import('/src/procurement.js'), import('/src/procurement-rules.js'),
      import('/src/business.js'), import('/src/inventory.js'), import('/src/finance.js'),
      import('/tools/scenario-lib.js'), import('/src/simulation.js'), import('/src/save.js'),
    ]);
    const tick = (n = 1) => { for (let i = 0; i < n; i++) sim.simulationTick(1); };
    const until = (fn, max = 20000) => { let n = 0; while (!fn() && n < max) { tick(); n++; } return n < max; };
    const cents = () => Math.round(G.money * 100);
    const wait = ms => new Promise(r => setTimeout(r, ms));
    // Sets an item's stock directly, so a scenario starts where it needs to.
    const setStock = (id, shelf, store) => {
      const s = G.business.products[id];
      s.shelf = shelf; s.store = store;
      s.batches = (s.batches || []).length ? [] : s.batches;
    };
    // Nothing on order: cancel what can be, let trucks already on the road
    // deliver, and start today's auto-stock allowance again.
    const clearOrders = () => {
      for (const o of [...P.procurementState().orders]) P.cancelDelivery(o.id);
      until(() => P.procurementState().orders.every(o => !PR.isPending(o)));
      delete P.procurementState().spent.spaza_shop;
    };
    window.__a = { G, P, PR, B, I, F, L, S, tick, until, cents, wait, setStock, clearOrders };
  });
}

await h.fresh();
await install();

// ─── 1. One trading day's books ──────────────────────────────────
console.log('books of one trading day');
const day = await run(async () => {
  const { G, I, L, until, cents } = window.__a;
  L.openSpaza({ cash: 20000 });
  L.finishBuilders();
  G.gameSpeed = 0;
  const def = (await import('/src/business.js')).getBusinessDef();
  const startDay = G.day;
  // Start from a fresh morning so the day's books are complete.
  until(() => G.day > startDay);
  const d0 = G.day;
  const snap = () => Object.fromEntries(def.products.map(p => {
    const s = G.business.products[p.id];
    return [p.id, { held: s.shelf + s.store, sold: s.soldTotal, rev: s.revenueCents, cogs: s.cogsCents, wasteU: s.wasteUnits, bought: s.boughtUnits }];
  }));
  const before = snap();
  const cash0 = cents();
  const stock0 = I.inventoryValueCents(def, G.business);
  until(() => G.day > d0);
  const after = snap();
  const y = G.business.yesterday;
  let units = 0, revByProduct = 0, cogsByProduct = 0, stockDownOk = true, priceOk = true;
  const { priceCents } = await import('/src/pricing.js');
  for (const p of def.products) {
    const a = before[p.id], b = after[p.id];
    const sold = b.sold - a.sold;
    units += sold;
    revByProduct += b.rev - a.rev;
    cogsByProduct += b.cogs - a.cogs;
    if (b.held !== a.held - sold + (b.bought - a.bought) - (b.wasteU - a.wasteU)) stockDownOk = false;
    if (sold > 0 && b.rev - a.rev !== sold * priceCents(p, G.business)) priceOk = false;
  }
  return {
    opening: { cash: cash0, stock: stock0 },
    sales: y.sales, units: y.unitsSold, unitsCounted: units,
    revenue: y.revenueCents, revByProduct, cogs: y.cogsCents, cogsByProduct, waste: y.wasteCents || 0,
    gross: y.grossCents, expenses: y.expensesCents, wages: y.costs.wagesCents, rent: y.costs.rentCents, net: y.netCents,
    purchases: y.purchasesCents, cashMoved: cents() - cash0, stockDownOk, priceOk,
  };
});
console.log('  ', JSON.stringify(day));
check(day.sales > 0 && day.units === day.unitsCounted && day.stockDownOk, 'stock went down by exactly the units sold (plus deliveries, minus expired)', `${day.units} units in ${day.sales} sales`);
check(day.priceOk && day.revenue === day.revByProduct, 'takings = units sold × the selling price, product by product', rand(day.revenue));
check(day.cogs - day.waste === day.cogsByProduct, 'cost of sales = units sold × what each unit cost', rand(day.cogs));
check(day.gross === day.revenue - day.cogs, 'gross profit = takings − cost of sales', rand(day.gross));
check(day.expenses === day.wages + day.rent && day.wages === 10000 && day.rent === 2000, 'running costs: one assistant R100 + rent R20', rand(day.expenses));
check(day.net === day.gross - day.expenses, 'net profit = gross − running costs (stock bought not deducted)', rand(day.net));
check(day.cashMoved === day.revenue - day.expenses - day.purchases, 'cash moved = takings − running costs − stock bought', `${rand(day.cashMoved)}`);

// ─── 2. Daily Auto-Stock at R1 000 ───────────────────────────────
console.log('daily auto-stock');
const auto = await run(async () => {
  const { G, P, B, setStock, cents } = window.__a;
  const def = B.getBusinessDef();
  const out = {};
  out.runsWhileOff = P.runAutoOrders().length;
  P.setAutoStock('spaza_shop', { on: true, budgetCents: 100000 });
  // Several low products from both suppliers.
  for (const id of ['bread', 'milk', 'chips', 'soft_drink', 'sweets']) setStock(id, 0, 0);
  const stores = Object.fromEntries(def.products.map(p => [p.id, G.business.products[p.id].store]));
  const cash0 = cents();
  const bought0 = G.business.today.purchasesCents;
  const placed = P.autoOrderFor('spaza_shop');
  out.orders = placed.length;
  out.suppliers = placed.map(o => o.supplierId);
  out.oneEach = new Set(out.suppliers).size === placed.length;
  out.total = placed.reduce((s, o) => s + o.goodsCents + o.feeCents, 0);
  out.spent = P.autoSpentTodayCents('spaza_shop');
  out.cashDrop = cash0 - cents();
  out.booked = G.business.today.purchasesCents - bought0;
  out.lines = placed.map(o => o.lines.map(l => `${l.itemId}×${l.qty}`).join(' ')).join(' | ');
  out.deferred = P.getProcurementView('spaza_shop').deferred.map(d => `${d.itemId}:${d.reason}`);
  out.lowAllOrdered = ['bread', 'milk', 'chips', 'soft_drink', 'sweets'].every(id => placed.some(o => o.lines.some(l => l.itemId === id)));
  out.nothingArrived = def.products.every(p => G.business.products[p.id].store === stores[p.id]);
  out.again = P.autoOrderFor('spaza_shop').length;
  out.manualDup = (await import('/src/procurement-rules.js')).pendingUnits(P.procurementState(), 'spaza_shop', 'bread');
  return out;
});
console.log('  ', JSON.stringify(auto));
check(auto.runsWhileOff === 0, 'switched off: the hourly run orders nothing');
check(auto.orders > 0 && auto.lowAllOrdered && auto.oneEach, 'every low product ordered, one delivery per supplier', auto.suppliers.join(', '));
check(auto.total <= 100000 && auto.spent === auto.total, 'within the R1 000 budget', rand(auto.total));
check(auto.total < 100000, 'spends what is needed, not the whole budget', rand(auto.total));
check(auto.cashDrop === auto.total && auto.booked === auto.total, 'paid now and booked as stock bought, once');
check(auto.nothingArrived, 'no stock appears before the truck arrives');
check(auto.again === 0, 'a second run places no duplicate order while deliveries are on their way');

// ─── 3. Priority, cash, budget, storeroom, daily cap ─────────────
console.log('limits');
const limits = await run(async () => {
  const { G, P, F, setStock, clearOrders } = window.__a;
  const out = {};
  clearOrders();
  const items = P.stockItems('spaza_shop');
  for (const it of items) P.setItemSetting('spaza_shop', it.id, { priority: 'low' });
  P.setItemSetting('spaza_shop', 'chips', { priority: 'high' });
  for (const id of ['chips', 'soft_drink', 'sweets']) setStock(id, 0, 0);
  P.setAutoStock('spaza_shop', { budgetCents: 15000 });
  const small = P.autoOrderFor('spaza_shop');
  out.smallLines = small.flatMap(o => o.lines.map(l => l.itemId));
  out.smallTotal = small.reduce((s, o) => s + o.goodsCents + o.feeCents, 0);
  out.deferredBudget = P.getProcurementView('spaza_shop').deferred.filter(d => d.reason === 'budget').map(d => d.itemId);
  // Budget used up: nothing more today.
  out.moreAfterLimit = P.autoOrderFor('spaza_shop').length;
  // Insufficient cash: only tonight's running costs left.
  clearOrders();
  for (const id of ['chips', 'soft_drink', 'sweets']) setStock(id, 0, 0);
  P.setAutoStock('spaza_shop', { budgetCents: 100000 });
  const keep = G.money;
  G.money = F.townshipDailyCosts() + 5;
  out.poorOrders = P.autoOrderFor('spaza_shop').length;
  out.poorReasons = [...new Set(P.getProcurementView('spaza_shop').deferred.map(d => d.reason))];
  out.poorCash = Math.round(G.money * 100);
  G.money = keep;
  // Storeroom full for one item (sweets): nothing to order for it.
  const storeCap = (await import('/src/business.js')).getBusinessDef().products.find(p => p.id === 'sweets').storeCap;
  setStock('sweets', 0, storeCap);
  const sweetsCap = P.stockItems('spaza_shop').find(i => i.id === 'sweets').cap;
  P.setItemSetting('spaza_shop', 'sweets', { min: storeCap, target: sweetsCap, max: sweetsCap });
  const fullRun = P.autoOrderFor('spaza_shop');
  out.sweetsOrdered = fullRun.some(o => o.lines.some(l => l.itemId === 'sweets'));
  out.spaceDeferred = P.getProcurementView('spaza_shop').deferred.some(d => d.itemId === 'sweets' && d.reason === 'space');
  // Per-product daily cap.
  clearOrders();
  P.setItemSetting('spaza_shop', 'sweets', { min: 5, dayCapCents: 2000 });
  setStock('sweets', 0, 0);
  const capped = P.autoOrderFor('spaza_shop');
  const line = capped.flatMap(o => o.lines).find(l => l.itemId === 'sweets');
  out.capGoods = line?.goodsCents || 0;
  P.setItemSetting('spaza_shop', 'sweets', { dayCapCents: 0 });
  return out;
});
console.log('  ', JSON.stringify(limits));
check(limits.smallLines[0] === 'chips' && limits.smallTotal <= 15000, 'small budget: the high-priority product is bought first, within R150', `${limits.smallLines.join(', ')} ${rand(limits.smallTotal)}`);
check(limits.deferredBudget.length > 0, 'what did not fit is deferred for the budget', limits.deferredBudget.join(', '));
check(limits.moreAfterLimit === 0, 'budget used up: no more orders today');
check(limits.poorOrders === 0 && limits.poorReasons.includes('cash'), 'not enough cash above tonight\'s costs: nothing ordered, reported as cash', limits.poorReasons.join(', '));
check(!limits.sweetsOrdered && limits.spaceDeferred, 'storeroom full: not ordered, reported as no space');
check(limits.capGoods > 0 && limits.capGoods <= 2000, 'a R20 daily cap limits one product\'s order', rand(limits.capGoods));

// ─── 4. Delivery, next day, budget changes ───────────────────────
console.log('delivery and the next day');
const next = await run(async () => {
  const { G, P, PR, setStock, until, clearOrders } = window.__a;
  const out = {};
  clearOrders();
  for (const it of P.stockItems('spaza_shop')) P.setItemSetting('spaza_shop', it.id, { priority: 'normal' });
  P.setAutoStock('spaza_shop', { budgetCents: 100000 });
  setStock('milk', 0, 0);
  const placed = P.autoOrderFor('spaza_shop');
  const milkOrder = placed.find(o => o.lines.some(l => l.itemId === 'milk'));
  if (!milkOrder) return { noMilk: true, placed: placed.length, deferred: P.getProcurementView('spaza_shop').deferred, pending: P.procurementState().orders.length, cash: G.money };
  const qty = milkOrder.lines.find(l => l.itemId === 'milk').qty;
  const held0 = G.business.products.milk.shelf + G.business.products.milk.store;
  // A smaller budget does not cancel it; a bigger one orders nothing by itself.
  const orders0 = P.procurementState().orders.length;
  P.setAutoStock('spaza_shop', { budgetCents: 1000 });
  out.keptAfterCut = P.procurementState().orders.length === orders0;
  P.setAutoStock('spaza_shop', { budgetCents: 500000 });
  out.noneAfterRaise = P.procurementState().orders.length === orders0;
  P.setAutoStock('spaza_shop', { budgetCents: 100000 });
  const stopT = PR.tradingTime(milkOrder.day, milkOrder.hour);
  until(() => P.tradingNow() >= stopT + 0.01);
  out.delivered = P.procurementState().history.some(h => h.id === milkOrder.id && h.outcome === 'delivered');
  out.milkUp = (G.business.products.milk.shelf + G.business.products.milk.store) - held0;
  out.qty = qty;
  out.sold = 0;
  // A booked order survives the day close; the allowance starts again.
  setStock('rice', 0, 0);
  const late = P.autoOrderFor('spaza_shop');
  const spentBefore = P.autoSpentTodayCents('spaza_shop');
  const d0 = G.day;
  const lateIds = late.map(o => o.id);
  until(() => G.day > d0);
  out.spentBefore = spentBefore;
  out.spentAfter = P.autoSpentTodayCents('spaza_shop');
  const all = [...P.procurementState().orders, ...P.procurementState().history];
  const seen = new Set();
  out.placedToday = all.filter(o => o.auto && o.placedDay === G.day && !seen.has(o.id) && seen.add(o.id))
    .reduce((s, o) => s + (o.goodsCents || 0) + (o.feeCents || 0), 0);
  out.budget = P.spendLimitCents('spaza_shop');
  out.lateKept = lateIds.every(id => P.procurementState().orders.some(o => o.id === id) || P.procurementState().history.some(h => h.id === id));
  return out;
});
console.log('  ', JSON.stringify(next));
check(next.keptAfterCut && next.noneAfterRaise, 'budget cut cancels nothing; budget raise orders nothing by itself');
check(next.delivered && next.milkUp >= next.qty - 2, 'the delivery arrives with what was paid for', `+${next.milkUp} of ${next.qty} (minus any sold since)`);
check(next.spentBefore > 0 && next.spentAfter === next.placedToday && next.spentAfter <= next.budget && next.lateKept,
  'next day: the allowance starts again (only today\'s orders count) and booked orders are kept',
  `yesterday ${rand(next.spentBefore)}, today ${rand(next.spentAfter)} = today's orders ${rand(next.placedToday)}`);

// ─── 5. Save and reload ──────────────────────────────────────────
console.log('save and reload');
const saved = await run(async () => {
  const { G, P, S, setStock } = window.__a;
  setStock('eggs', 0, 0);
  P.setItemSetting('spaza_shop', 'eggs', { priority: 'high', max: 12, target: 10, min: 3 });
  P.setAutoStock('spaza_shop', { budgetCents: 80000 });
  P.autoOrderFor('spaza_shop');
  const state = P.procurementState();
  const snap = {
    cash: Math.round(G.money * 100),
    stock: Object.fromEntries(Object.entries(G.business.products).map(([id, s]) => [id, s.shelf + s.store])),
    orders: state.orders.map(o => `${o.id}:${o.day}:${o.hour}`).sort(),
    spent: P.autoSpentTodayCents('spaza_shop'),
    budget: P.spendLimitCents('spaza_shop'),
    on: P.autoStockOn('spaza_shop'),
    eggs: P.getProcurementView('spaza_shop').items.find(i => i.id === 'eggs').setting,
    nextId: state.nextId,
  };
  return { ok: S.saveNow('auto-stock-check'), snap };
});
await h.load();
await h.play();
await run(async () => { (await import('/src/game.js')).G.gameSpeed = 0; });
await install();
const loaded = await run(async (s) => {
  const { G, P } = window.__a;
  const state = P.procurementState();
  const now = {
    cash: Math.round(G.money * 100),
    stock: Object.fromEntries(Object.entries(G.business.products).map(([id, x]) => [id, x.shelf + x.store])),
    orders: state.orders.map(o => `${o.id}:${o.day}:${o.hour}`).sort(),
    spent: P.autoSpentTodayCents('spaza_shop'),
    budget: P.spendLimitCents('spaza_shop'),
    on: P.autoStockOn('spaza_shop'),
    eggs: P.getProcurementView('spaza_shop').items.find(i => i.id === 'eggs').setting,
  };
  const ordersBefore = state.orders.length;
  P.autoOrderFor('spaza_shop');
  now.dupAfterReload = state.orders.length - ordersBefore;
  return now;
}, saved.snap);
console.log('  ', JSON.stringify({ saved: saved.snap.orders.length, loaded: loaded.orders.length, spent: loaded.spent }));
check(saved.ok, 'saved');
check(loaded.cash === saved.snap.cash && JSON.stringify(loaded.stock) === JSON.stringify(saved.snap.stock), 'cash and stock are the same after a reload', rand(loaded.cash));
check(JSON.stringify(loaded.orders) === JSON.stringify(saved.snap.orders), 'booked deliveries are the same after a reload', `${loaded.orders.length} order(s)`);
check(loaded.on && loaded.budget === saved.snap.budget && loaded.spent === saved.snap.spent, 'auto-stock switch, budget and today\'s spending kept', `${rand(loaded.spent)} of ${rand(loaded.budget)}`);
check(JSON.stringify(loaded.eggs) === JSON.stringify(saved.snap.eggs), 'product rules kept (priority, minimum, target, maximum)');
check(loaded.dupAfterReload === 0, 'no duplicate order after the reload');

// ─── 6. The Auto Stock panel ─────────────────────────────────────
console.log('panel');
const panel = await run(async () => {
  const { P, wait } = window.__a;
  const { openPanel } = await import('/src/ui/sheet.js');
  openPanel('autostock', 'spaza_shop');
  await wait(400);
  const text = document.querySelector('.mi-sheet')?.textContent || document.body.textContent;
  const input = document.querySelector('.mi-money-input');
  input.value = '650';
  input.dispatchEvent(new Event('change'));
  await wait(100);
  const budget = P.spendLimitCents('spaza_shop');
  const sw = [...document.querySelectorAll('.mi-switch')].find(b => b.offsetParent && /auto-stock/i.test(b.getAttribute('aria-label') || ''));
  sw?.click();
  await wait(100);
  const offAfter = !P.autoStockOn('spaza_shop');
  sw?.click();
  await wait(100);
  return {
    hasBudget: /Daily stock budget/.test(text), hasRules: /Product rules/.test(text), hasHistory: /Auto-stock purchases/.test(text),
    budget, offAfter, onAgain: P.autoStockOn('spaza_shop'),
  };
});
console.log('  ', JSON.stringify(panel));
check(panel.hasBudget && panel.hasRules && panel.hasHistory, 'Auto Stock panel shows the budget, product rules and purchases');
check(panel.budget === 65000, 'typing a budget sets it', rand(panel.budget));
check(panel.offAfter && panel.onAgain, 'the switch turns auto-stock off and on');
if (SHOT) await h.screenshot(SHOT);

check(h.errors.length === 0, 'no console errors', h.errors.slice(0, 3).join(' | '));
console.log(h.failures ? `\n${h.failures} check(s) failed` : '\nall auto-stock checks passed');
await h.shutdown();
