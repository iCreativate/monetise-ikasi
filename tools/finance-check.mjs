// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — business books check (dev tool, Node, no deps)
//  Plays a fresh township game in headless Chrome (like
//  township-measure.mjs) and checks the books against the cash:
//    - cash moved = takings - stock bought - capital - running costs,
//      every day and since the start, to the cent
//    - the day's charge equals the sum of each business's cost lines
//    - wages equal the salaries of the business's own staff
//    - a closed business takes nothing but still pays its costs
//    - stock held moved by stock bought less cost of goods
//    - every sale is charged at the business's own prices (--price-share
//      sets every price to that share of list at the start; 1 = list)
//    - history, cost lines and prices survive a save and reload
//    - no console errors; the dashboard is screenshotted
//    node tools/finance-check.mjs [--days 6] [--business spaza|kota|both] [--price-share 1.1] [--shot out.png]
//  Needs Google Chrome and python3. Exits 1 if a check fails.
// ═══════════════════════════════════════════════════════════════

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const DAYS = Number(arg('days', 6));
const WHICH = arg('business', 'both');
const SHOT = arg('shot', null);
const PRICE_SHARE = Number(arg('price-share', 1));
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTTP_PORT = 8790 + Math.floor(Math.random() * 100);
const CDP_PORT = 9390 + Math.floor(Math.random() * 100);
const STEP_DT = 4;
// Day on which the kota is closed for the whole day (both or kota runs).
const CLOSED_DAY = 3;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'mi-finance-'));
const server = spawn('python3', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-gpu', '--window-size=1280,720', 'about:blank',
], { stdio: 'ignore' });

async function shutdown(code) {
  server.kill();
  const exited = new Promise(r => chrome.once('exit', r));
  chrome.kill();
  await Promise.race([exited, sleep(3000)]);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  process.exit(code);
}

let targets;
for (let i = 0; i < 150 && !targets; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json(); } catch { await sleep(200); }
}
if (!targets) { console.error('Chrome did not start (set CHROME to its path).'); await shutdown(1); }

const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let nextId = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    errors.push((d.exception?.description || d.text).split('\n')[0]);
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    errors.push(m.params.args.map(a => a.value ?? a.description).join(' ').split('\n')[0]);
  }
});
const send = (method, params = {}) => new Promise(r => {
  const id = ++nextId;
  pending.set(id, r);
  ws.send(JSON.stringify({ id, method, params }));
});
async function run(fn, ...args) {
  const r = await send('Runtime.evaluate', {
    expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true,
  });
  const ex = r.result?.exceptionDetails;
  if (ex) throw new Error(ex.exception?.description || ex.text);
  return r.result.result.value;
}

let failures = 0;
function check(ok, label, detail = '') {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `  (${detail})` : ''}`);
}

// Cash since the start, as the books see it: every closed day in history
// plus the open day (a customer can pay between steps).
const BOOKS = async () => {
  const { G } = await import('/src/game.js');
  const { ownedBusinessIds, ledgerFor } = await import('/src/empire.js');
  let flow = 0;
  const per = {};
  for (const id of ownedBusinessIds()) {
    const L = ledgerFor(id);
    const rows = L.history || [];
    const t = L.today;
    const closed = rows.reduce((s, x) => s + x.revenueCents - x.purchasesCents - x.capitalCents - x.expensesCents, 0);
    const open = t.revenueCents - t.purchasesCents - (t.capitalCents || 0);
    per[id] = { closed, open, days: rows.length };
    flow += closed + open;
  }
  return { money: G.money, flow, per };
};

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/` });
await sleep(2500);

await run(async () => {
  localStorage.clear();
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const play = document.getElementById('mi-play-btn');
  for (let i = 0; i < 300 && play && play.disabled; i++) await wait(100);
  play?.click();
  await wait(900);
  document.getElementById('mission-start-btn')?.click();
  await wait(500);
});

const setup = await run(async (which) => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const B = await import('/src/business.js');
  const F = await import('/src/food.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  G.gameSpeed = 0;
  const out = { startCents: Math.round(G.money * 100), injectedCents: 0 };
  const equipAll = (id) => { for (const e of getCatalogEntry(id).equipment) O.buyEquipment(id, e.id); };
  if (which !== 'kota') {
    out.spaza = O.buyBusiness('spaza_shop').ok;
    equipAll('spaza_shop');
    for (const p of B.getBusinessDef().products) B.orderProduct(p.id, p.reorderQty, { quiet: true });
    O.hireStaff('spaza_shop');
    O.openBusiness('spaza_shop');
  }
  if (which !== 'spaza') {
    G.money += 30000;
    out.injectedCents += 3000000;
    G.world.plots.plot_kota = 'available';
    const entry = getCatalogEntry('kota_takeaway');
    const unlock = entry.unlock;
    entry.unlock = {};
    out.kota = O.buyBusiness('kota_takeaway').ok;
    entry.unlock = unlock;
    equipAll('kota_takeaway');
    F.restockLowIngredients('kota_takeaway');
    O.hireStaff('kota_takeaway');
    O.openBusiness('kota_takeaway');
  }
  return out;
}, WHICH);

const priced = await run(async (share) => {
  const O = await import('/src/ownership.js');
  const { ownedBusinessIds, resolveBusinessDef } = await import('/src/empire.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const { listPriceCents } = await import('/src/pricing.js');
  const out = {};
  for (const id of ownedBusinessIds()) {
    const def = resolveBusinessDef(getCatalogEntry(id).playableDef);
    for (const it of def.products || def.menu) {
      const r = O.setItemPrice(id, it.id, Math.round(listPriceCents(it) * share));
      out[`${id}/${it.id}`] = r.priceCents;
    }
  }
  return out;
}, PRICE_SHARE);
console.log('prices', JSON.stringify(priced));
console.log('setup', JSON.stringify(setup));

const rand = c => `R${(c / 100).toFixed(2)}`;

for (let d = 0; d < DAYS; d++) {
  const row = await run(async (stepDt, closedDay) => {
    const { G } = await import('/src/game.js');
    const { simulationTick } = await import('/src/simulation.js');
    const B = await import('/src/business.js');
    const F = await import('/src/food.js');
    const O = await import('/src/ownership.js');
    const { ownedBusinessIds, ledgerFor, staffOf, getBusinessRecord } = await import('/src/empire.js');
    const { lowStockProducts } = await import('/src/inventory.js');
    const { businessCostLines, todayCostLines } = await import('/src/finance.js');
    const { serviceEquipment, conditionOf } = await import('/src/equipment.js');
    G.gameSpeed = 0;
    const startDay = G.day;
    const kotaOwned = !!getBusinessRecord('kota_takeaway');
    if (kotaOwned && startDay === closedDay) O.closeBusiness('kota_takeaway');
    if (kotaOwned && startDay === closedDay + 1) O.openBusiness('kota_takeaway');
    if (G.business) {
      const def = B.getBusinessDef();
      for (const p of lowStockProducts(def, G.business)) B.orderProduct(p.id, B.suggestedOrder(p.id), { quiet: true });
    }
    for (const id of F.foodBusinessIds()) F.restockLowIngredients(id);
    const moneyBefore = G.money;
    const todayBefore = {};
    for (const id of ownedBusinessIds()) {
      const t = ledgerFor(id).today;
      todayBefore[id] = t.revenueCents - t.purchasesCents - (t.capitalCents || 0) - (t.maintenanceCents || 0);
    }
    // Service one worn item on day 5 to verify on-the-spot payment and booking.
    let serviced = null;
    if (startDay === 5 && conditionOf('spaza_shop', 'drinks_fridge') < 100) {
      serviced = serviceEquipment('spaza_shop', 'drinks_fridge');
    }
    // What the close will book: charged lines plus any maintenance paid today.
    const expected = {};
    const salaries = {};
    for (const id of ownedBusinessIds()) {
      expected[id] = todayCostLines(id);
      salaries[id] = Math.round(staffOf(id).reduce((t, a) => t + (a.salary || 0), 0) * 100);
    }
    for (let i = 0; i < 2000 && G.day === startDay && !G.gameOver; i++) simulationTick(stepDt);
    const out = { day: startDay, serviced, chargeCents: Math.round(G.metrics.dailyCosts * 100), deltaCents: Math.round((G.money - moneyBefore) * 100), biz: {} };
    for (const id of ownedBusinessIds()) {
      const L = ledgerFor(id);
      const y = L.yesterday;
      const t = L.today;
      out.biz[id] = {
        status: getBusinessRecord(id).status,
        expected: expected[id], costs: y.costs, salaries: salaries[id],
        revenueCents: y.revenueCents, purchasesCents: y.purchasesCents, capitalCents: y.capitalCents || 0,
        cogsCents: y.cogsCents, expensesCents: y.expensesCents, netCents: y.netCents, sales: y.sales,
        before: todayBefore[id], after: t.revenueCents - t.purchasesCents - (t.capitalCents || 0) - (t.maintenanceCents || 0),
        historyDay: L.history.at(-1)?.day,
        condition: getBusinessRecord(id).condition,
      };
    }
    return out;
  }, STEP_DT, CLOSED_DAY);

  console.log(`day ${row.day}: charge ${rand(row.chargeCents)}, cash moved ${rand(row.deltaCents)}`);
  let booked = 0;
  let lines = 0;
  let maint = 0;
  for (const [id, b] of Object.entries(row.biz)) {
    console.log(`  ${id} [${b.status}]: revenue ${rand(b.revenueCents)}, stock ${rand(b.purchasesCents)}, capital ${rand(b.capitalCents)}, ` +
      `cogs ${rand(b.cogsCents)}, costs ${rand(b.expensesCents)} ${JSON.stringify(b.costs)}, net ${rand(b.netCents)}`);
    booked += b.revenueCents - b.purchasesCents - b.capitalCents - b.expensesCents - b.before + b.after;
    lines += b.expensesCents;
    maint += b.costs.maintenanceCents || 0;
    check(JSON.stringify(b.costs) === JSON.stringify(b.expected), `${id}: booked cost lines are the business's own`);
    check(b.costs.wagesCents === b.salaries, `${id}: wages equal its staff's salaries`, rand(b.salaries));
    check(b.netCents === b.revenueCents - b.cogsCents - b.expensesCents, `${id}: net = revenue - cost of goods - costs`);
    check(b.historyDay === row.day, `${id}: day ${row.day} kept in history`);
    if (id === 'kota_takeaway' && row.day === CLOSED_DAY) {
      check(b.revenueCents === 0 && b.sales === 0, 'kota closed all day: no sales');
      check(b.expensesCents > 0, 'kota closed all day: still pays wages, rent and utilities', rand(b.expensesCents));
    }
  }
  if (row.serviced) {
    check(row.serviced.ok && row.biz.spaza_shop.costs.maintenanceCents === row.serviced.costCents,
      'service paid on the spot and booked as maintenance', rand(row.serviced.costCents));
  }
  check(row.chargeCents === lines - maint, 'day charge = sum of charged cost lines (excludes maintenance)', `${rand(row.chargeCents)} vs ${rand(lines - maint)}`);
  check(row.deltaCents === booked, 'cash moved = what the books say (nothing off the books)', `${rand(row.deltaCents)} vs ${rand(booked)}`);
}

console.log('since the start');
const total = await run(BOOKS);
const moved = Math.round(total.money * 100) - setup.startCents - setup.injectedCents;
check(moved === total.flow, 'cash since the start = takings - stock - capital - costs', `${rand(moved)} vs ${rand(total.flow)}`);

const stock = await run(async () => {
  const { ownedBusinessIds, ledgerFor, resolveBusinessDef, stockValueCents } = await import('/src/empire.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const { G } = await import('/src/game.js');
  const out = {};
  for (const id of ownedBusinessIds()) {
    const L = ledgerFor(id);
    const rows = [...L.history, L.today];
    const bought = rows.reduce((s, x) => s + x.purchasesCents, 0);
    const cogs = rows.reduce((s, x) => s + x.cogsCents, 0);
    // Food being cooked has left the store but is not yet cost of goods.
    const cooking = (G.orders || []).filter(o => o.businessId === id && (o.state === 'cooking' || o.state === 'ready')).reduce((s, o) => s + (o.cogsCents || 0), 0);
    out[id] = { held: stockValueCents(resolveBusinessDef(getCatalogEntry(id).playableDef), L), bought, cogs, cooking };
  }
  return out;
});
// Every unit sold was charged at the business's own price (prices are fixed for the run).
const takings = await run(async () => {
  const { ownedBusinessIds, ledgerFor, resolveBusinessDef } = await import('/src/empire.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const { priceCents } = await import('/src/pricing.js');
  const out = {};
  for (const id of ownedBusinessIds()) {
    const L = ledgerFor(id);
    const def = resolveBusinessDef(getCatalogEntry(id).playableDef);
    let expected = 0;
    for (const it of def.products || def.menu) {
      const sold = L.kind === 'food' ? L.menu[it.id].soldTotal : L.products[it.id].soldTotal;
      expected += sold * priceCents(it, L);
    }
    out[id] = { expected, booked: L.lifetime.revenueCents };
  }
  return out;
});
for (const [id, t] of Object.entries(takings)) {
  check(t.expected === t.booked, `${id}: takings = units sold x its own prices`, `${rand(t.booked)} vs ${rand(t.expected)}`);
}

for (const [id, s] of Object.entries(stock)) {
  const diff = s.held - (s.bought - s.cogs - s.cooking);
  // Average cost is rounded to the cent per unit, so a few rand of drift is expected over a few days.
  check(Math.abs(diff) <= 500, `${id}: stock held = bought - cost of goods`, `held ${rand(s.held)}, bought ${rand(s.bought)}, cogs ${rand(s.cogs)}, cooking ${rand(s.cooking)}, diff ${rand(diff)}`);
}

// Save, reload and continue: history and lifetime cost lines must come back unchanged.
const snapshot = async () => {
  const { ownedBusinessIds, ledgerFor, getBusinessRecord } = await import('/src/empire.js');
  const out = {};
  for (const id of ownedBusinessIds()) {
    const L = ledgerFor(id);
    out[id] = JSON.stringify({ history: L.history, costs: L.stats.costs, expenses: L.stats.expensesCents, yesterday: L.yesterday.costs, capital: L.lifetime.capitalCents, prices: L.prices, condition: getBusinessRecord(id).condition });
  }
  return out;
};
const before = await run(snapshot);
const saved = await run(async () => (await import('/src/save.js')).saveNow('finance-check'));
check(saved === true, 'game saved');
await send('Page.reload');
await sleep(2500);
await run(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const play = document.getElementById('mi-play-btn');
  for (let i = 0; i < 300 && play && play.disabled; i++) await wait(100);
  play?.click();
  await wait(1200);
});
const after = await run(snapshot);
for (const id of Object.keys(before)) check(before[id] === after[id], `${id}: history, cost lines and prices unchanged after reload`);

if (SHOT) {
  const shots = await run(async () => {
    const { ownedBusinessIds } = await import('/src/empire.js');
    return ownedBusinessIds();
  });
  for (const id of shots) {
    await run(async (bid) => {
      const { G } = await import('/src/game.js');
      G.gameSpeed = 0;
      const { openGameSection } = await import('/src/ui/game-ui.js');
      openGameSection('business', bid);
      await new Promise(r => setTimeout(r, 600));
      const h = [...document.querySelectorAll('.mi-root .mi-bars')].pop();
      h?.scrollIntoView({ block: 'center' });
      await new Promise(r => setTimeout(r, 300));
    }, id);
    const r = await send('Page.captureScreenshot', { format: 'png' });
    const file = SHOT.replace(/\.png$/, `-${id}.png`);
    writeFileSync(file, Buffer.from(r.result.data, 'base64'));
    console.log(`  screenshot ${file}`);
    // Where the prices are set: the kitchen menu, or one product's order view.
    await run(async (bid) => {
      const { openGameSection } = await import('/src/ui/game-ui.js');
      const { getBusinessDef } = await import('/src/business.js');
      if (bid === 'spaza_shop') openGameSection('order', getBusinessDef().products.find(p => p.id === 'bread').id);
      else openGameSection('kitchen', bid);
      await new Promise(r => setTimeout(r, 600));
      document.querySelector('.mi-root .mi-price')?.scrollIntoView({ block: 'start' });
      await new Promise(r => setTimeout(r, 300));
    }, id);
    const p = await send('Page.captureScreenshot', { format: 'png' });
    const pfile = SHOT.replace(/\.png$/, `-${id}-prices.png`);
    writeFileSync(pfile, Buffer.from(p.result.data, 'base64'));
    console.log(`  screenshot ${pfile}`);
  }
}

check(errors.length === 0, 'no console errors', errors.length ? [...new Set(errors)].join(' | ') : '');
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
await shutdown(failures ? 1 : 0);
