// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — end-to-end playthrough check (dev tool, Node, no deps)
//  Plays one township run in headless Chrome through the game's own
//  functions, the way a player would, and checks the books after every step:
//    1–6   new game with the starting cash; buy, build, equip, stock, staff
//          (several roles) and open a spaza
//    7–10  trade: takings come from sales at the shop's prices, stock goes
//          down by what was sold, wages equal the staff's pay, net profit =
//          takings − cost of goods − running costs, cash moves as booked
//    11–13 earn the premises upgrade, buy it, hire more and see capacity and
//          footfall rise
//    14–15 a Kota takeaway and a barber shop with their own books; closing
//          one stops its sales and not the others'; reopening restarts them
//          running out of cash: bills owed, never negative cash, paid back
//    16–17 save, reload the page and find everything as it was
//  After every phase: no duplicate ids, staff only in owned businesses,
//  equipment only from the catalogue, no negative stock, batches add up.
//    node tools/e2e-check.mjs [--days 3] [--shot out.png]
//  Exits 1 when any check fails.
// ═══════════════════════════════════════════════════════════════

import { startBrowser } from './cdp.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const DAYS = Number(arg('days', 3));
const SHOT = arg('shot', null);

const b = await startBrowser({ name: 'e2e' });
const { run, check } = b;
const step = (n, text) => console.log(`\n${n}. ${text}`);

// In the page: the helpers every step uses.
const PAGE = async () => {
  if (window.__e2e) return;
  const L = await import('/tools/scenario-lib.js');
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const B = await import('/src/business.js');
  const E = await import('/src/empire.js');
  const F = await import('/src/food.js');
  const D = await import('/src/distress.js');
  const R = await import('/src/business-registry.js');
  const C = await import('/src/new-game-config.js');
  const { getRoomInstances } = await import('/src/map.js');
  const { BUSINESSES } = await import('/src/business-config.js');
  const cents = (r) => Math.round(r * 100);
  const defOf = (id) => E.resolveBusinessDef(R.getCatalogEntry(id).playableDef);
  const stockCents = (id) => E.stockValueCents(defOf(id), E.ledgerFor(id));

  // Cash since `mark`, as each business's books see it: closed days in
  // history plus the open day (maintenance is paid on the spot).
  const flowCents = () => {
    const per = {};
    let total = 0;
    for (const id of E.ownedBusinessIds()) {
      const l = E.ledgerFor(id);
      const closed = (l.history || []).reduce((s, x) => s + x.revenueCents - x.purchasesCents - x.capitalCents - x.expensesCents, 0);
      const t = l.today;
      const open = t.revenueCents - t.purchasesCents - (t.capitalCents || 0) - (t.maintenanceCents || 0);
      per[id] = closed + open;
      total += per[id];
    }
    return { total, per };
  };

  // Everything about one business that a player or the books rely on.
  const books = (id) => {
    const l = E.ledgerFor(id);
    const rec = E.getBusinessRecord(id);
    const hist = l.history || [];
    // Lifetime totals: history keeps only the last 30 days.
    const sum = (k) => l.lifetime?.[k] || 0;
    return {
      id, status: rec?.status, level: rec?.level, upgrades: E.ownedUpgrades(id),
      staff: E.staffOf(id).map(a => ({ id: a.id, role: a.roleKey, salaryCents: cents(a.salary ?? 0) })),
      revenueCents: sum('revenueCents'), purchasesCents: sum('purchasesCents'), cogsCents: sum('cogsCents'),
      capitalCents: sum('capitalCents'), sales: sum('sales'), days: hist.length,
      stockCents: stockCents(id), yesterday: l.yesterday || null, last: hist[hist.length - 1] || null,
      today: { revenueCents: l.today.revenueCents, sales: l.today.sales },
    };
  };

  // Data integrity: returns a list of problems (empty when sound).
  const integrity = () => {
    const bad = [];
    const owned = new Set(E.ownedBusinessIds());
    const ids = G.agents.map(a => a.id);
    if (new Set(ids).size !== ids.length) bad.push('duplicate agent ids');
    const visitorIds = (G.visitors || []).map(v => v.id);
    if (new Set(visitorIds).size !== visitorIds.length) bad.push('duplicate visitor ids');
    for (const a of G.agents) {
      if (a.roleKey === 'ceo') continue;
      const bid = a.businessId || G.business?.businessId;
      if (!owned.has(bid)) bad.push(`${a.name} works for ${bid}, not owned`);
      const def = bid && owned.has(bid) ? defOf(bid) : null;
      if (def && !def.staff?.[a.roleKey]) bad.push(`${a.name} has role ${a.roleKey}, not in ${bid}`);
      if (!(a.salary > 0)) bad.push(`${a.name} has no salary`);
    }
    for (const id of owned) {
      const entry = R.getCatalogEntry(id);
      const rec = E.getBusinessRecord(id);
      if (!entry) { bad.push(`${id} not in the catalogue`); continue; }
      const known = new Set(entry.equipment.map(e => e.id));
      const eq = Array.isArray(rec.equipment) ? rec.equipment : Object.keys(rec.equipment || {});
      for (const e of eq) if (!known.has(e)) bad.push(`${id} owns unknown equipment ${e}`);
      if (new Set(eq).size !== eq.length) bad.push(`${id} owns the same equipment twice`);
      const l = E.ledgerFor(id);
      if (!l) { bad.push(`${id} has no books`); continue; }
      const def = defOf(id);
      const items = l.kind === 'food' ? l.ingredients : l.products;
      const lifeOf = Object.fromEntries([...(def.products || []), ...(def.allIngredients || def.ingredients || [])].map(x => [x.id, x.shelfLifeDays]));
      for (const [k, s] of Object.entries(items || {})) {
        for (const f of ['shelf', 'store', 'qty']) if (typeof s[f] === 'number' && (s[f] < 0 || !Number.isFinite(s[f]))) bad.push(`${id} ${k}.${f} = ${s[f]}`);
        // Only perishables are kept in dated batches.
        if (lifeOf[k] && Array.isArray(s.batches)) {
          const onHand = (s.shelf || 0) + (s.store || 0);
          const inBatches = s.batches.reduce((t, x) => t + x.qty, 0);
          if (Math.abs(inBatches - onHand) > 1e-6) bad.push(`${id} ${k}: batches ${inBatches} ≠ held ${onHand}`);
          if (s.batches.some(x => !(x.qty > 0) || !(x.daysLeft > 0))) bad.push(`${id} ${k}: empty or expired batch`);
        }
      }
      const plot = entry.location?.plotId;
      if (plot && E.plotStatus(plot) !== 'owned') bad.push(`${id} plot ${plot} is ${E.plotStatus(plot)}`);
      const rooms = getRoomInstances().filter(r => r.premisesOf === id);
      if (!rooms.length) bad.push(`${id} has no premises on the map`);
    }
    for (const id of Object.keys(G.ledgers || {})) if (!owned.has(id)) bad.push(`books for ${id}, not owned`);
    if (!Number.isFinite(G.money) || G.money < 0) bad.push(`cash ${G.money}`);
    return bad;
  };

  window.__e2e = { L, G, O, B, E, F, D, R, C, BUSINESSES, cents, defOf, stockCents, flowCents, books, integrity, getRoomInstances };
};

const integrity = async (label) => {
  const bad = await run(() => window.__e2e.integrity());
  check(bad.length === 0, `data sound ${label}`, bad.slice(0, 6).join('; '));
};

// ─── 1. New game ─────────────────────────────────────────────
await b.fresh();
await run(PAGE);
step(1, 'New game');
const start = await run(() => {
  const { G, E, C, cents } = window.__e2e;
  return { cash: G.money, config: C.NEW_GAME?.startCash ?? null, owned: E.ownedBusinessIds(), staff: G.agents.filter(a => a.roleKey !== 'ceo').length, day: G.day };
});
check(start.config != null && start.cash === start.config, `starts with the configured cash (R${start.cash})`, `config R${start.config}`);
check(start.owned.length === 0 && start.staff === 0, 'no business and no staff yet', JSON.stringify(start));
const locked = await run(() => window.__e2e.O.checkBusinessPurchase('kota_takeaway'));
check(!locked.ok, 'the Kota cannot be bought before it unlocks', locked.reason);

// ─── 2–3. Buy and set up a spaza ─────────────────────────────
step(2, 'Buy a spaza');
const bought = await run(() => {
  const { G, O, E, R, cents } = window.__e2e;
  const before = cents(G.money);
  const price = O.checkBusinessPurchase('spaza_shop').price;
  const r = O.buyBusiness('spaza_shop');
  return { ok: r.ok, reason: r.reason, paid: before - cents(G.money), price: cents(price || 0), status: E.getBusinessStatus('spaza_shop'), capital: E.ledgerFor('spaza_shop')?.today.capitalCents };
});
check(bought.ok, 'bought', bought.reason);
check(bought.paid > 0 && bought.paid === bought.price && bought.paid === bought.capital, `paid the advertised R${bought.paid / 100}, booked as capital`, `price ${bought.price}, capital ${bought.capital}`);
check(bought.status !== 'operational', `not trading before setup (${bought.status})`);

step(3, 'Premises built');
const built = await run(() => {
  const { L, getRoomInstances } = window.__e2e;
  const done = L.finishBuilders();
  return { done, rooms: getRoomInstances().filter(r => r.premisesOf === 'spaza_shop').length };
});
check(built.done && built.rooms > 0, `premises finished (${built.rooms} room)`);
const early = await run(() => window.__e2e.O.checkOpen('spaza_shop'));
check(!early.ok, `cannot open without equipment, stock and staff (${early.reason})`);

// ─── 4. Equipment and stock ──────────────────────────────────
step(4, 'Buy equipment and stock');
const equip = await run(() => {
  const { G, O, B, R, E, cents, stockCents } = window.__e2e;
  G.money += 10000;
  const entry = R.getCatalogEntry('spaza_shop');
  let spent = 0;
  for (const e of entry.equipment) {
    const before = cents(G.money);
    const r = O.buyEquipment('spaza_shop', e.id);
    if (r.ok) spent += before - cents(G.money);
  }
  const owned = Object.keys(E.getBusinessRecord('spaza_shop').equipment || {});
  const twice = O.buyEquipment('spaza_shop', entry.equipment[0].id);
  const capital = E.ledgerFor('spaza_shop').today.capitalCents;
  const beforeStock = cents(G.money);
  const stock0 = stockCents('spaza_shop');
  for (const p of B.getBusinessDef().products) B.orderProduct(p.id, B.suggestedOrder(p.id), { quiet: true });
  const paid = beforeStock - cents(G.money);
  return {
    items: entry.equipment.length, owned: owned.length, twice: twice.ok, spent, capital,
    paid, purchases: E.ledgerFor('spaza_shop').today.purchasesCents, stockAdded: stockCents('spaza_shop') - stock0,
  };
});
check(equip.owned === equip.items, `all ${equip.items} items of equipment owned`);
check(!equip.twice, 'the same equipment cannot be bought twice');
check(equip.capital === bought.capital + equip.spent, 'equipment booked as capital, not as a running cost');
check(equip.paid > 0 && equip.paid === equip.purchases && Math.abs(equip.stockAdded - equip.paid) <= 50,
  `stock bought for R${equip.paid / 100}: cash, books and stock held agree`, `held +${equip.stockAdded}`);

// ─── 5–6. Staff and opening ──────────────────────────────────
step(5, 'Hire staff in different roles');
const hired = await run(() => {
  const { G, O, E } = window.__e2e;
  const slots = E.getHiringStatus('spaza_shop').map(s => s.role.role);
  const roles = [...new Set(slots)];
  const out = [];
  for (const role of roles) { const r = O.hireStaff('spaza_shop', role); out.push({ role, ok: r.ok, reason: r.reason }); }
  if (O.checkHire('spaza_shop').ok) O.hireStaff('spaza_shop');
  return { roles, out, staff: E.staffOf('spaza_shop').map(a => a.roleKey) };
});
console.log(`  roles on offer: ${hired.roles.join(', ')}; hired: ${hired.staff.join(', ')}`);
check(hired.staff.length >= 2, `${hired.staff.length} staff hired`, JSON.stringify(hired.out));
check(new Set(hired.staff).size >= Math.min(2, hired.roles.length), 'more than one role filled', hired.out.filter(x => !x.ok).map(x => `${x.role}: ${x.reason}`).join('; '));

step(6, 'Open the business');
const opened = await run(() => {
  const { O, E } = window.__e2e;
  const r = O.openBusiness('spaza_shop');
  return { ok: r.ok, reason: r.reason, status: E.getBusinessStatus('spaza_shop') };
});
check(opened.ok && opened.status === 'operational', 'open', opened.reason);
await integrity('after setup');

// ─── 7–10. Trade ─────────────────────────────────────────────
step('7–10', `Trade ${DAYS} days`);
const traded = await run((days) => {
  const { G, L, E, books, flowCents, cents, stockCents } = window.__e2e;
  const cash0 = cents(G.money);
  const flow0 = flowCents().total;
  const stock0 = stockCents('spaza_shop');
  const before = books('spaza_shop');
  const reports = L.tradeDays(days, { seedWith: 11, eachDay: L.restockSpaza });
  const after = books('spaza_shop');
  const l = E.ledgerFor('spaza_shop');
  const rows = l.history.slice(-days);
  const salaries = E.staffOf('spaza_shop').reduce((s, a) => s + cents(a.salary), 0);
  return {
    cashMoved: cents(G.money) - cash0, flow: flowCents().total - flow0,
    sales: after.sales - before.sales, revenue: after.revenueCents - before.revenueCents,
    stockMoved: stockCents('spaza_shop') - stock0,
    bought: after.purchasesCents - before.purchasesCents, cogs: after.cogsCents - before.cogsCents,
    rows: rows.map(r => ({ day: r.day, rev: r.revenueCents, cogs: r.cogsCents, exp: r.expensesCents, net: r.netCents, wages: r.wagesCents ?? r.costs?.wagesCents, sales: r.sales })),
    salaries, report: L.rowOf(reports[reports.length - 1], 'spaza_shop'),
  };
}, DAYS);
for (const r of traded.rows) console.log(`  day ${r.day}: ${r.sales} sales, takings R${r.rev / 100}, cost of goods R${r.cogs / 100}, running costs R${r.exp / 100}, net R${r.net / 100}`);
check(traded.sales > 0 && traded.revenue > 0, `customers bought (${traded.sales} sales, R${traded.revenue / 100})`);
check(Math.abs(traded.stockMoved - (traded.bought - traded.cogs)) <= 100, 'stock held moved by bought − sold (at cost)', `held ${traded.stockMoved}, bought ${traded.bought} − cogs ${traded.cogs}`);
check(traded.rows.every(r => r.wages === traded.salaries), `wages each day = the staff's pay (R${traded.salaries / 100})`, traded.rows.map(r => r.wages).join(','));
check(traded.rows.every(r => r.net === r.rev - r.cogs - r.exp), 'net profit = takings − cost of goods − running costs, every day');
check(traded.cashMoved === traded.flow, `cash moved as booked (R${traded.cashMoved / 100})`, `books R${traded.flow / 100}`);
check(!!traded.report?.lines?.length, 'the day report shows the spaza', '');
await integrity('after trading');

// ─── 11–13. Reinvest and grow ────────────────────────────────
step(11, 'Earn and buy the premises upgrade');
const upgrade = await run(() => {
  const { G, L, E, O, B, cents, defOf } = window.__e2e;
  let days = 0;
  while (!E.checkPremisesUpgrade('spaza_shop').ok && days < 30) {
    const c = E.checkPremisesUpgrade('spaza_shop');
    if (c.reason === 'cant_afford') { G.money += c.shortfall + 500; continue; }
    L.tradeDays(1, { seedWith: 100 + days, eachDay: L.restockSpaza });
    days++;
  }
  const check = E.checkPremisesUpgrade('spaza_shop');
  const caps0 = B.getBusinessDef().products.map(p => p.shelfCap ?? p.storeCap ?? 0).join(',');
  const footfall0 = B.customerArrivalChance();
  const cash0 = cents(G.money);
  const cap0 = E.ledgerFor('spaza_shop').today.capitalCents || 0;
  const r = O.upgradePremises('spaza_shop');
  L.finishBuilders();
  return {
    days, ok: r.ok, reason: r.reason || check.reason, level: E.premisesLevelOf('spaza_shop'),
    paid: cash0 - cents(G.money), cost: cents(check.next?.cost || 0),
    capital: (E.ledgerFor('spaza_shop').today.capitalCents || 0) - cap0,
    caps0, caps1: B.getBusinessDef().products.map(p => p.shelfCap ?? p.storeCap ?? 0).join(','),
    footfall0, footfall1: B.customerArrivalChance(), revenue: G.totalRevenue,
  };
});
check(upgrade.ok && upgrade.level === 2, `premises level 2 after ${upgrade.days} more days (takings to date R${Math.round(upgrade.revenue)})`, upgrade.reason);
check(upgrade.paid === upgrade.cost && upgrade.capital === upgrade.cost, `paid R${upgrade.paid / 100}, booked as capital`);

step(12, 'More staff and capacity');
const grow = await run(() => {
  const { G, O, E, L } = window.__e2e;
  const n0 = E.staffOf('spaza_shop').length;
  const blocked = O.checkHire('spaza_shop');
  const blockedBy = E.getHiringStatus('spaza_shop').map(s => s.blockedBy).find(Boolean) || null;
  // The kiosk has two places behind the counter until level 3: trade there.
  let days = 0;
  while (E.premisesLevelOf('spaza_shop') < 3 && days < 60) {
    const c = E.checkPremisesUpgrade('spaza_shop');
    if (c.reason === 'cant_afford') G.money += c.shortfall + 500;
    if (c.ok || c.reason === 'cant_afford') { O.upgradePremises('spaza_shop'); L.finishBuilders(); continue; }
    // The milestone also asks for fittings: buy them as a player would.
    for (const i of c.requirements?.items || []) {
      if (i.type !== 'fitting' || i.met) continue;
      const u = E.checkUpgrade('spaza_shop', i.need);
      if (u.reason === 'cant_afford') G.money += u.upgrade.cost;
      E.buyUpgrade('spaza_shop', i.need);
    }
    L.tradeDays(1, { seedWith: 200 + days, eachDay: L.restockSpaza });
    days++;
  }
  // A role that waits on a fitting: buy the fitting, then hire.
  const bought = [];
  for (const s of E.getHiringStatus('spaza_shop')) {
    if (s.reason !== 'needs_equipment') continue;
    for (const u of s.missing) {
      const c = E.checkUpgrade('spaza_shop', u);
      if (c.reason === 'cant_afford') G.money += c.upgrade.cost;
      if (E.buyUpgrade('spaza_shop', u).ok) bought.push(u);
    }
  }
  const r = O.checkHire('spaza_shop');
  if (r.ok) O.hireStaff('spaza_shop');
  return {
    n0, n1: E.staffOf('spaza_shop').length, reason: r.reason, bought, roles: E.staffOf('spaza_shop').map(a => a.roleKey),
    blocked: blocked.ok ? null : `${blocked.reason}${blockedBy ? ` (${blockedBy})` : ''}`, days, level: E.premisesLevelOf('spaza_shop'),
  };
});
check(!!grow.blocked, `at level 2 the counter is full, so no more hires (${grow.blocked})`);
check(grow.level === 3, `premises level 3 after ${grow.days} more days`);
check(upgrade.caps1 !== upgrade.caps0, 'shelves and storeroom hold more', `${upgrade.caps0} → ${upgrade.caps1}`);
check(grow.n1 > grow.n0, `staff ${grow.n0} → ${grow.n1} (${grow.roles.join(', ')}) after buying ${grow.bought.join(', ') || 'nothing'}`, grow.reason);

step(13, 'The business grows');
check(upgrade.footfall1 > upgrade.footfall0, `more customers arrive (${upgrade.footfall0.toFixed(4)} → ${upgrade.footfall1.toFixed(4)} a tick)`);
const after = await run(() => {
  const { L, books } = window.__e2e;
  const before = books('spaza_shop');
  L.tradeDays(2, { seedWith: 7, eachDay: L.restockSpaza });
  const now = books('spaza_shop');
  return { sales: now.sales - before.sales, status: now.status, level: now.level };
});
check(after.status === 'operational' && after.sales > 0, `trading at level ${after.level} (${after.sales} sales in 2 days)`);
await integrity('after the upgrade');

// ─── 14–15. Second and third businesses ──────────────────────
step(14, 'Buy and run a Kota takeaway and a barber shop');
const second = await run(() => {
  const { G, L, E, books } = window.__e2e;
  G.money += 40000;
  const k = L.buyOrderBusiness('kota_takeaway');
  const s = L.buyOrderBusiness('barber_shop');
  const before = Object.fromEntries(['spaza_shop', 'kota_takeaway', 'barber_shop'].map(id => [id, books(id)]));
  L.tradeDays(2, { seedWith: 21, eachDay: L.restockSpaza });
  const now = Object.fromEntries(['spaza_shop', 'kota_takeaway', 'barber_shop'].map(id => [id, books(id)]));
  return { kota: k.ok, kotaReason: k.reason, barber: s.ok, barberReason: s.reason, before, now };
});
check(second.kota && second.barber, 'both bought, set up and opened', `${second.kotaReason || ''} ${second.barberReason || ''}`);
for (const id of ['spaza_shop', 'kota_takeaway', 'barber_shop']) {
  const d = second.now[id].sales - second.before[id].sales;
  const r = second.now[id].revenueCents - second.before[id].revenueCents;
  check(d > 0 && r > 0, `${id}: ${d} sales, R${r / 100} in 2 days`);
}

step(15, 'Separate books');
const sep = await run(() => {
  const { G, E, cents, flowCents } = window.__e2e;
  const ids = E.ownedBusinessIds();
  const ledgers = ids.map(id => E.ledgerFor(id));
  const distinct = new Set(ledgers).size === ids.length;
  const wages = ids.map(id => {
    const y = E.ledgerFor(id).yesterday;
    const pay = E.staffOf(id).reduce((s, a) => s + cents(a.salary), 0);
    return { id, booked: y?.costs?.wagesCents, pay, staff: E.staffOf(id).length };
  });
  const staffSets = ids.map(id => E.staffOf(id).map(a => a.id));
  const overlap = staffSets.flat().length !== new Set(staffSets.flat()).size;
  return { ids, distinct, wages, overlap, flow: flowCents() };
});
check(sep.distinct, `${sep.ids.length} businesses, each with its own books`);
check(!sep.overlap, 'nobody works for two businesses');
for (const w of sep.wages) check(w.booked === w.pay, `${w.id}: wages booked R${w.booked / 100} = its own ${w.staff} staff's pay`, `pay R${w.pay / 100}`);

step('15b', 'Close the Kota for a day, then reopen it');
const closing = await run(() => {
  const { L, O, E, books } = window.__e2e;
  const c = O.closeBusiness('kota_takeaway');
  const before = { kota: books('kota_takeaway'), spaza: books('spaza_shop'), barber: books('barber_shop') };
  L.tradeDays(1, { seedWith: 31, eachDay: L.restockSpaza });
  const shut = { kota: books('kota_takeaway'), spaza: books('spaza_shop'), barber: books('barber_shop') };
  const y = E.ledgerFor('kota_takeaway').yesterday;
  const o = O.openBusiness('kota_takeaway');
  L.tradeDays(1, { seedWith: 32, eachDay: L.restockSpaza });
  const reopened = books('kota_takeaway');
  return {
    closed: c.ok, status: shut.kota.status,
    kotaSales: shut.kota.sales - before.kota.sales, kotaCosts: y?.expensesCents,
    others: (shut.spaza.sales - before.spaza.sales) + (shut.barber.sales - before.barber.sales),
    reopened: o.ok, salesAfter: reopened.sales - shut.kota.sales,
  };
});
check(closing.closed && closing.kotaSales === 0, `closed Kota sold nothing (${closing.status})`);
check(closing.kotaCosts > 0, `closed Kota still paid its running costs (R${closing.kotaCosts / 100})`);
check(closing.others > 0, `the spaza and barber kept trading (${closing.others} sales)`);
check(closing.reopened && closing.salesAfter > 0, `reopened Kota sells again (${closing.salesAfter} sales)`);
await integrity('with three businesses');

step('15c', 'Cash runs out, then recovers');
const broke = await run(() => {
  const { G, L, D, E, O, cents } = window.__e2e;
  // Everything shut for a day with R1 in hand: nothing comes in to pay the bills.
  const kept = G.money;
  const ids = E.ownedBusinessIds();
  for (const id of ids) O.closeBusiness(id);
  G.money = 1;
  L.tradeDays(1, { seedWith: 41 });
  const owing = D.totalArrearsCents();
  const low = G.money;
  const statuses = ids.map(id => E.getBusinessStatus(id));
  G.money += kept;
  for (const id of ids) O.openBusiness(id);
  const paid = E.ownedBusinessIds().map(id => D.businessArrearsCents(id) > 0 ? D.payArrears(id).ok : true);
  return { owing, low, statuses, paid: paid.every(Boolean), after: D.totalArrearsCents() };
});
check(broke.low >= 0, `cash never went below zero (R${broke.low.toFixed(2)})`);
check(broke.owing > 0, `unpaid bills owed instead (R${broke.owing / 100})`);
check(broke.paid && broke.after === 0, 'arrears paid off once cash came back');

// ─── 16–17. Save and reload ──────────────────────────────────
step(16, 'Save and reload');
const SNAP = () => {
  const { G, E, books } = window.__e2e;
  const ids = E.ownedBusinessIds();
  return {
    money: Math.round(G.money * 100), day: G.day, totalRevenue: Math.round(G.totalRevenue),
    businesses: ids.map(id => {
      const x = books(id);
      const l = E.ledgerFor(id);
      return {
        id, status: x.status, level: x.level, upgrades: x.upgrades, staff: x.staff.map(s => `${s.id}:${s.role}:${s.salaryCents}`).sort(),
        history: (l.history || []).map(h => `${h.day}:${h.revenueCents}:${h.netCents}`).join('|'),
        stockCents: x.stockCents, prices: JSON.stringify(l.prices || {}),
        equipment: JSON.stringify(Object.keys(E.getBusinessRecord(id).equipment || {}).sort()),
      };
    }),
  };
};
const saved = await run(async (snap) => {
  const { G } = window.__e2e;
  G.gameSpeed = 0;
  const ok = (await import('/src/save.js')).saveNow('e2e');
  return { ok, snap: (0, eval)(`(${snap})`)() };
}, SNAP.toString());
check(saved.ok === true, 'saved');
await b.load();
await b.play();
await run(async () => { (await import('/src/game.js')).G.gameSpeed = 0; });
await run(PAGE);
const loaded = await run((snap) => (0, eval)(`(${snap})`)(), SNAP.toString());

step(17, 'Progress intact');
check(loaded.day === saved.snap.day, `same day (${loaded.day})`);
check(Math.abs(loaded.money - saved.snap.money) <= 1, `same cash (R${loaded.money / 100})`, `saved R${saved.snap.money / 100}`);
for (const s of saved.snap.businesses) {
  const l = loaded.businesses.find(x => x.id === s.id);
  const diff = l ? Object.keys(s).filter(k => JSON.stringify(s[k]) !== JSON.stringify(l[k])) : ['missing'];
  check(diff.length === 0, `${s.id}: status, level, staff, books, stock, prices and equipment as saved`, diff.map(k => `${k}: ${JSON.stringify(s[k]).slice(0, 80)} → ${JSON.stringify(l?.[k]).slice(0, 80)}`).join('; '));
}
await integrity('after reload');
const resumed = await run(() => {
  const { L, books, E } = window.__e2e;
  const before = E.ownedBusinessIds().map(id => books(id).sales);
  L.tradeDays(1, { seedWith: 51, eachDay: L.restockSpaza });
  return E.ownedBusinessIds().map((id, i) => ({ id, sales: books(id).sales - before[i] }));
});
check(resumed.every(r => r.sales > 0), 'all three trade after the reload', resumed.map(r => `${r.id} ${r.sales}`).join(', '));

if (SHOT) {
  await run(async () => { (await import('/src/ui/game-ui.js')).openGameSection('businesses'); });
  await new Promise(r => setTimeout(r, 400));
  await b.screenshot(SHOT);
}

check(b.errors.length === 0, 'no console errors', [...new Set(b.errors)].slice(0, 5).join(' | '));
check(b.failed.length === 0, 'no failed requests', [...new Set(b.failed)].slice(0, 5).join(' | '));
console.log(b.failures ? `\n${b.failures} check(s) failed` : '\nall checks passed');
await b.shutdown();
