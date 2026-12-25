// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — delivery truck check (dev tool, Node, no deps)
//  Plays the live game in headless Chrome and follows real stock orders
//  (docs/PROCUREMENT.md):
//    - no truck before an order; the truck image loads
//    - a spaza order placed from the Deliveries panel gets a truck that
//      sets off no earlier than the order, and the order shows as on the
//      way (and can no longer be cancelled) from then
//    - the truck parks at the spaza as the stock reaches the storeroom,
//      unloads, drives off and leaves the map
//    - a cancelled order has no truck
//    - the Kota and barber get trucks at their own shops
//    - trucks are worked out from saved orders, so a reload shows them
//    - no console errors
//    node tools/truck-check.mjs [--shot out.png]
//  Needs Google Chrome and python3. Exits 1 if a check fails.
// ═══════════════════════════════════════════════════════════════

import { startBrowser, sleep } from './cdp.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const SHOT = arg('shot', null);

const h = await startBrowser({ name: 'trucks' });
const { run, check } = h;

async function install() {
  await run(async () => {
    const [{ G }, P, PR, TR, { PROCUREMENT }, L, sim, S, R] = await Promise.all([
      import('/src/game.js'), import('/src/procurement.js'), import('/src/procurement-rules.js'),
      import('/src/truck-rules.js'), import('/src/procurement-config.js'), import('/tools/scenario-lib.js'),
      import('/src/simulation.js'), import('/src/save.js'), import('/src/renderer/trucks.js'),
    ]);
    const C = PROCUREMENT.trucks;
    const trucks = () => TR.trucksAt(P.truckDeliveries(), P.tradingNow(), C.stops, C);
    // What the renderer would draw this frame.
    const drawn = () => { const list = []; R.pushTruckRenderables(list); return list.map(r => r.data); };
    const tick = (n = 1) => { for (let i = 0; i < n; i++) sim.simulationTick(1); };
    const until = (fn, max = 8000) => { let n = 0; while (!fn() && n < max) { tick(); n++; } return n < max; };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    window.__t = { G, P, PR, TR, C, L, S, trucks, drawn, tick, until, wait };
  });
}

async function reload() {
  await h.load();
  await h.play();
  await run(async () => { (await import('/src/game.js')).G.gameSpeed = 0; });
  await install();
}

await h.fresh();
await install();

// ─── The spaza, ordered from the Deliveries panel ─────────────────
console.log('spaza');
const start = await run(async () => {
  const { G, L, P, trucks, drawn, wait } = window.__t;
  L.openSpaza({ cash: 20000 });
  L.finishBuilders();
  G.gameSpeed = 0;
  const before = { trucks: trucks().length };
  // The image loads on the first frame that asks for it.
  drawn();
  for (let i = 0; i < 40 && !(await import('/src/renderer/trucks.js')); i++) await wait(50);
  await wait(1500);
  const { openPanel } = await import('/src/ui/sheet.js');
  openPanel('deliveries', 'spaza_shop');
  await wait(300);
  const btn = [...document.querySelectorAll('button')].find(b => b.offsetParent && /^Order/.test(b.textContent.trim()) && !b.disabled);
  btn?.click();
  await wait(200);
  const o = P.procurementState().orders[0];
  return { ...before, ordered: !!o, placedT: o && P.tradingNow(), status: o?.status };
});
check(start.trucks === 0, 'no truck before anything is ordered');
check(start.ordered && start.status === 'scheduled', 'order placed from the Deliveries panel, booked');

const route = await run(async () => {
  const { G, P, PR, C, trucks, drawn, until, tick } = window.__t;
  const o = P.procurementState().orders[0];
  const stopT = PR.tradingTime(o.day, o.hour);
  const placedT = PR.tradingTime(o.placedDay, o.placedHour);
  const out = { stopT, placedT };
  // First frame with a truck.
  until(() => trucks().length > 0);
  const t0 = trucks()[0];
  out.firstSeen = P.tradingNow();
  out.firstPose = t0;
  out.statusWhenSeen = o.status;
  out.cancelRefused = !P.cancelDelivery(o.id).ok;
  out.drawnWhileDriving = drawn().length === 1;
  // Just before the stop: still booked, truck nearly there; stock not in.
  until(() => P.tradingNow() >= stopT - 0.05);
  const item = o.lines[0].itemId;
  const ledger = G.business.products[item];
  out.storeBefore = ledger.store;
  out.poseBefore = trucks()[0];
  // The stop: delivered and parked.
  until(() => !P.procurementState().orders.length);
  out.deliveredAt = P.tradingNow();
  out.storeAfter = G.business.products[item].store;
  out.parked = trucks()[0];
  // Unloading, then leaving, then gone.
  until(() => P.tradingNow() >= stopT + C.unloadHours + 0.5);
  out.leaving = trucks()[0];
  until(() => trucks().length === 0);
  out.goneAt = P.tradingNow();
  out.drawnAfter = drawn().length;
  tick(1);
  return out;
});
console.log('  ', JSON.stringify({ ...route, firstPose: undefined }));
const stop = { x: 29, y: 34 };
check(route.firstSeen >= route.placedT - 1e-9, 'the truck sets off no earlier than the order was placed',
  `ordered ${route.placedT.toFixed(2)}, seen ${route.firstSeen.toFixed(2)}`);
check(route.firstPose.phase === 'arriving' && route.firstPose.x < stop.x && route.firstPose.facing === '+x', 'it drives in along Main Road towards the spaza');
check(route.statusWhenSeen === 'on_the_way' && route.cancelRefused, 'the order is on the way from then and can no longer be cancelled');
check(route.drawnWhileDriving, 'the renderer draws it (truck art loaded)');
check(route.poseBefore.phase === 'arriving' && Math.abs(route.poseBefore.x - stop.x) < 0.5, 'nearly at the shop just before the stop, stock not yet in',
  `x ${route.poseBefore.x.toFixed(2)}, store ${route.storeBefore}`);
check(route.deliveredAt >= route.stopT && route.deliveredAt < route.stopT + 0.05 && route.storeAfter > route.storeBefore,
  'the stock reaches the storeroom at the stop', `${route.storeBefore} -> ${route.storeAfter}`);
check(route.parked?.phase === 'unloading' && route.parked.x === stop.x && route.parked.y === stop.y, 'the truck is parked at the spaza as it is delivered');
check(route.leaving?.phase === 'leaving' && route.leaving.x > stop.x, 'after unloading it drives off');
check(route.drawnAfter === 0 && route.goneAt > route.stopT, 'and leaves the map');

// ─── Cancelled before it sets off ─────────────────────────────────
const cancelled = await run(async () => {
  const { P, trucks } = window.__t;
  const v = P.getProcurementView('spaza_shop');
  const item = v.items.find(i => i.space > 0 && i.suppliers.includes('kasi_wholesale'));
  const r = P.placeOrder('spaza_shop', 'kasi_wholesale', [{ itemId: item.id, qty: 1 }], { quiet: true });
  const before = r.order.status;
  const c = P.cancelDelivery(r.order.id);
  return { before, cancelled: c.ok, trucks: trucks().length };
});
check(cancelled.before === 'scheduled' && cancelled.cancelled && cancelled.trucks === 0, 'an order cancelled before its truck sets off has no truck');

// ─── Kota and barber ──────────────────────────────────────────────
console.log('kota and barber');
const others = await run(async () => {
  const { G, L, P, C, trucks, until } = window.__t;
  G.money += 100000;
  L.buyOrderBusiness('kota_takeaway');
  L.buyOrderBusiness('barber_shop');
  L.finishBuilders();
  const placed = {};
  for (const [id, sup] of [['kota_takeaway', 'kasi_wholesale'], ['barber_shop', 'fade_pro']]) {
    const item = P.getProcurementView(id).items.find(i => i.suppliers.includes(sup) && i.space > 0);
    placed[id] = P.placeOrder(id, sup, [{ itemId: item.id, qty: Math.max(1, Math.min(5, item.space)) }], { quiet: true }).ok;
  }
  const parked = {};
  until(() => {
    for (const t of trucks()) if (t.phase === 'unloading') parked[t.businessId] = { x: t.x, y: t.y };
    return parked.kota_takeaway && parked.barber_shop;
  });
  return { placed, parked, stops: { kota_takeaway: C.stops.kota_takeaway, barber_shop: C.stops.barber_shop } };
});
for (const id of ['kota_takeaway', 'barber_shop']) {
  const p = others.parked[id], s = others.stops[id];
  check(others.placed[id] && p && p.x === s.x && p.y === s.y, `${id}: its truck parks at its own shop on School Street`, JSON.stringify(p));
}

// ─── Save and reload ──────────────────────────────────────────────
console.log('save and reload');
const saved = await run(async () => {
  const { P, S, trucks, until } = window.__t;
  const item = P.getProcurementView('spaza_shop').items.find(i => i.space > 0 && i.suppliers.includes('kasi_wholesale'));
  P.placeOrder('spaza_shop', 'kasi_wholesale', [{ itemId: item.id, qty: 1 }], { quiet: true });
  until(() => trucks().some(t => t.businessId === 'spaza_shop' && t.phase === 'arriving'));
  const t = trucks().find(x => x.businessId === 'spaza_shop');
  const o = P.procurementState().orders.find(x => x.businessId === 'spaza_shop');
  return { saved: S.saveNow('truck-check'), pose: t, at: P.tradingNow(), order: { id: o.id, day: o.day, hour: o.hour } };
});
await reload();
// The clock runs on while the page reloads, so the truck is compared with
// where its saved timetable puts it now.
const loaded = await run(async (s) => {
  const { G, P, TR, C, trucks } = window.__t;
  G.gameSpeed = 0;
  const o = P.procurementState().orders.find(x => x.id === s.order.id);
  const d = P.truckDeliveries().find(x => x.id === s.order.id);
  const pose = trucks().find(x => x.id === s.order.id);
  const expected = d && TR.truckPose(d, 0, P.tradingNow(), C.stops.spaza_shop, C);
  return { same: !!o && o.day === s.order.day && o.hour === s.order.hour, pose, expected, at: P.tradingNow() };
}, saved);
check(saved.saved && loaded.same, 'after a reload the delivery is still booked for the same stop');
check(loaded.pose && loaded.expected && Math.abs(loaded.pose.x - loaded.expected.x) < 1e-6 && loaded.pose.y === loaded.expected.y
  && loaded.at >= saved.at && (loaded.pose.x >= saved.pose.x - 1e-6),
  'and its truck carries on along the road from where it was', `${saved.pose?.x?.toFixed(2)} -> ${loaded.pose?.x?.toFixed(2)}`);

if (SHOT) {
  await run(async () => {
    const { P, PR, until } = window.__t;
    const o = P.procurementState().orders.find(x => x.businessId === 'spaza_shop');
    if (o) until(() => P.tradingNow() >= PR.tradingTime(o.day, o.hour) + 0.3);
    (await import('/src/engine.js')).centerOn(29, 33, 1.6);
  });
  await sleep(800);
  await h.screenshot(SHOT);
  console.log(`  screenshot: ${SHOT}`);
}

check(h.errors.length === 0, 'no console errors', h.errors.slice(0, 3).join(' | '));
console.log(h.failures ? `\n${h.failures} check(s) failed` : '\nall truck checks passed');
await h.shutdown();
