// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — business decision scenarios (dev tool, Node, no deps)
//  Plays ten player decisions in headless Chrome, each from a fresh game,
//  and checks the outcome and what the player is told before and after:
//    overstaffing, understaffing, excessive pricing, underpricing, stock
//    shortages, overstocking, premature expansion, poor investment,
//    maintenance neglect and a successful recovery.
//  Days are traded with a seeded random stream (tools/scenario-lib.js), so
//  a baseline and a decision differ only by the decision.
//    node tools/scenario-check.mjs [--only name,name]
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
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTTP_PORT = 8990 + Math.floor(Math.random() * 100);
const CDP_PORT = 9590 + Math.floor(Math.random() * 100);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'mi-scenario-'));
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
process.on('uncaughtException', async (e) => { console.error(e); await shutdown(1); });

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

async function load() {
  await send('Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/` });
  for (let i = 0; i < 100; i++) {
    await sleep(200);
    const ready = await run(() => document.readyState === 'complete' && !!document.getElementById('mi-play-btn')).catch(() => false);
    if (ready) return;
  }
}

const startGame = async (clear) => {
  await run(async (wipe) => {
    if (wipe) localStorage.clear();
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const play = document.getElementById('mi-play-btn');
    for (let i = 0; i < 300 && play && play.disabled; i++) await wait(100);
    play?.click();
    await wait(900);
    if (document.getElementById('mission-modal')?.style.display !== 'none') document.getElementById('mission-start-btn')?.click();
    await wait(600);
  }, clear);
};

const ONLY = arg('only', null)?.split(',') || null;
const LIB = '/tools/scenario-lib.js';
const SETUP_SEED = 11;
const DAY_SEED = 29;

// A fresh game: no save, fresh modules, game loop paused.
async function fresh() {
  await load();
  await run(() => localStorage.clear());
  await load();
  await startGame(true);
  await run(async () => { (await import('/src/game.js')).G.gameSpeed = 0; });
}

async function scenario(name, fn) {
  if (ONLY && !ONLY.includes(name)) return;
  console.log(name);
  try {
    await fn();
  } catch (e) {
    check(false, `${name} ran`, String(e.message || e).split('\n')[0]);
  }
}

const pct = (x) => `${Math.round(x * 100)}%`;
const linesMatch = (lines, re) => (lines || []).some(l => re.test(l));

// A spaza at list prices (or all at the top or bottom of the range),
// restocked each morning, six seeded days after the opening day with
// reputation free to move: prices change who buys and how reputation grows.
async function pricedSpaza(prices) {
  await fresh();
  return run(async (lib, setupSeed, daySeed, prices) => {
    const L = await import(lib);
    const { G } = await import('/src/game.js');
    const O = await import('/src/ownership.js');
    const { priceOutlook } = await import('/src/forecast.js');
    const B = await import('/src/business.js');
    L.seed(setupSeed);
    const open = L.openSpaza({ assistants: 1 });
    L.restoreRandom();
    const def = B.getBusinessDef();
    if (prices) for (const p of def.products) O.setItemPrice('spaza_shop', p.id, prices === 'max' ? 999999 : 1);
    const item = def.products[0];
    const est = priceOutlook(def, item, G.business);
    const rep0 = G.reputation;
    const days = L.tradeDays(7, { seedWith: daySeed, eachDay: L.restockSpaza });
    const rows = days.slice(1).map(r => L.rowOf(r, 'spaza_shop'));
    const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
    const lost = {};
    for (const r of rows) for (const l of r.lost) lost[l.reason] = (lost[l.reason] || 0) + l.n;
    return {
      open: open.ok, est, rep0, rep: G.reputation, sales: sum('sales'), lostSales: sum('lostSales'), revenue: sum('revenueCents'),
      gross: sum('grossCents'), lost, lines: rows.flatMap(r => r.lines),
    };
  }, LIB, SETUP_SEED, DAY_SEED, prices);
}

let baseline = null;

await send('Runtime.enable');
await send('Page.enable');

await scenario('overstaffing', async () => {
  await fresh();
  const r = await run(async (lib, setupSeed, daySeed) => {
    const L = await import(lib);
    L.seed(setupSeed);
    const open = L.openSpaza({ assistants: 2 });
    L.restoreRandom();
    const days = L.tradeDays(2, { reputation: 20, seedWith: daySeed });
    return { open: open.ok, row: L.rowOf(days[1], 'spaza_shop') };
  }, LIB, SETUP_SEED, DAY_SEED);
  const staff = r.row?.staff?.[0];
  const wages = r.row?.costLines.find(c => c.key === 'wagesCents')?.cents;
  check(r.open && wages === 20000, 'two assistants open the spaza and cost R200 a day in wages', `${wages}c`);
  check(staff?.level === 'idle', 'on a quiet day they are idle most of the day', staff ? pct(staff.share) : 'no staff line');
  check(linesMatch(r.row?.lines, /busy \d+% of the open day, idle most of the day \(wages paid for waiting\)/), 'the day report says so');
});

await scenario('understaffing', async () => {
  await fresh();
  const r = await run(async (lib, setupSeed, daySeed) => {
    const L = await import(lib);
    L.seed(setupSeed);
    const open = L.openSpaza({ assistants: 1 });
    L.restoreRandom();
    const days = L.tradeDays(3, { reputation: 100, seedWith: daySeed });
    return { open: open.ok, rows: days.slice(1).map(d => L.rowOf(d, 'spaza_shop')) };
  }, LIB, SETUP_SEED, DAY_SEED);
  const levels = r.rows.map(x => x.staff[0]);
  const impatient = r.rows.reduce((t, x) => t + (x.lost.find(l => l.reason === 'impatient')?.n || 0), 0);
  check(r.open && levels.some(w => w?.level === 'stretched'), 'a busy day with one assistant leaves them barely a pause', levels.map(w => w && pct(w.share)).join(' '));
  check(r.rows.some(x => linesMatch(x.lines, /barely a pause \(customers may wait; another hire may help\)/)), 'the day report suggests another hire');
  check(impatient === 0 || r.rows.some(x => linesMatch(x.lines, /waited too long: more staff or faster equipment/)), 'customers who gave up waiting are reported with what to do', `${impatient} gave up`);
});

await scenario('excessive_pricing', async () => {
  baseline = baseline || await pricedSpaza(null);
  const dear = await pricedSpaza('max');
  check(baseline.open && dear.open, 'both spazas open');
  check(dear.est.share < 1 && dear.est.traffic < 1, 'before trading, the estimate shows fewer buyers and fewer customers coming',
    `buy ${pct(dear.est.share)}, footfall ${pct(dear.est.traffic)}`);
  check(dear.sales < baseline.sales, 'customers served fall at the top price', `${baseline.sales} → ${dear.sales}`);
  check(dear.rep < baseline.rep, 'reputation falls behind at the top price', `${baseline.rep.toFixed(1)} vs ${dear.rep.toFixed(1)} (from ${baseline.rep0})`);
  check(dear.gross < baseline.gross, 'over a week the top price earns less gross profit than the market price', `R${baseline.gross / 100} → R${dear.gross / 100}`);
  check(!linesMatch(dear.lines, /could not afford it/) || linesMatch(dear.lines, /could not afford it: check your prices/), 'lost-to-price lines point at prices');
});

await scenario('underpricing', async () => {
  baseline = baseline || await pricedSpaza(null);
  const cheap = await pricedSpaza('min');
  const margin = (x) => (x.revenue > 0 ? x.gross / x.revenue : 0);
  check(cheap.open, 'spaza open at the lowest prices');
  check(cheap.est.grossCents < cheap.est.listGrossCents, 'before trading, the estimate shows less gross than at the market price',
    `${cheap.est.grossCents}c vs ${cheap.est.listGrossCents}c per 10`);
  check(margin(cheap) < margin(baseline) - 0.05, 'gross margin on takings falls', `${pct(margin(baseline))} → ${pct(margin(cheap))}`);
  check(cheap.gross < baseline.gross, 'gross profit falls even if a few more buy', `R${baseline.gross / 100} → R${cheap.gross / 100}; sales ${baseline.sales} → ${cheap.sales}`);
});

await scenario('stock_shortage', async () => {
  await fresh();
  const r = await run(async (lib, setupSeed, daySeed) => {
    const L = await import(lib);
    const { G } = await import('/src/game.js');
    const Dc = await import('/src/decisions.js');
    L.seed(setupSeed);
    const open = L.openSpaza({ assistants: 1, emptyShare: 0.5 });
    L.restoreRandom();
    const days = L.tradeDays(2, { reputation: 50, seedWith: daySeed });
    const empty = Object.entries(G.business.products).find(([, s]) => s.shelf + s.store === 0)?.[0];
    return { open: open.ok, row: L.rowOf(days[1], 'spaza_shop'), est: empty ? Dc.stockEstimate('spaza_shop', empty) : null };
  }, LIB, SETUP_SEED, DAY_SEED);
  const byStock = r.row ? r.row.lost.filter(l => l.reason === 'nothing' || l.reason === 'walk_out').reduce((t, l) => t + l.n, 0) : 0;
  check(r.open && byStock > 0, 'empty shelves lose sales', `${byStock} lost to stock`);
  check(linesMatch(r.row?.lines, /(nothing they wanted was in stock: order more stock|some items were out, so they shopped elsewhere: keep every item stocked)/), 'the day report says to order stock');
  check(!r.est || r.est.daysLeft === 0 || r.est.ratePerDay === 0, 'an empty product shows no days of stock left', JSON.stringify(r.est));
});

await scenario('overstocking', async () => {
  await fresh();
  const r = await run(async (lib, setupSeed, daySeed) => {
    const L = await import(lib);
    const { G } = await import('/src/game.js');
    const B = await import('/src/business.js');
    const Dc = await import('/src/decisions.js');
    L.seed(setupSeed);
    const open = L.openSpaza({ assistants: 1 });
    L.restoreRandom();
    L.tradeDays(2, { reputation: 50, seedWith: daySeed });
    const def = B.getBusinessDef();
    const perishables = def.products.filter(p => p.shelfLifeDays);
    let room = 0, spoil = 0, ordered = true;
    for (const p of perishables) {
      const n = p.storeCap - G.business.products[p.id].store;
      if (n <= 0) continue;
      room += n;
      spoil += Dc.stockEstimate('spaza_shop', p.id, n).spoilUnits;
      ordered = B.orderProduct(p.id, n, { quiet: true })?.ok && ordered;
    }
    const est = { spoilUnits: spoil, items: perishables.map(p => p.id) };
    const days = L.tradeDays(6, { reputation: 20, seedWith: daySeed + 1 });
    const rows = days.map(x => L.rowOf(x, 'spaza_shop'));
    return { open: open.ok, room, est, ordered, waste: rows.reduce((t, x) => t + x.wasteCents, 0), lines: rows.flatMap(x => x.lines) };
  }, LIB, SETUP_SEED, DAY_SEED);
  check(r.open && r.ordered, 'every perishable ordered to fill the storeroom of a quiet spaza', `${r.room} units of ${r.est.items.join(', ')}`);
  check(r.est?.spoilUnits > 0, 'before paying, the order estimate warns that some will spoil', `${r.est?.spoilUnits} may spoil`);
  check(r.waste > 0, 'stock that does not sell in time is thrown away', `R${r.waste / 100} wasted`);
  check(linesMatch(r.lines, /Waste: R.* of stock spoiled or thrown away/), 'the day report shows the waste');
});

await scenario('premature_expansion', async () => {
  await fresh();
  const r = await run(async (lib, setupSeed, daySeed) => {
    const L = await import(lib);
    const { G } = await import('/src/game.js');
    const Dc = await import('/src/decisions.js');
    const O = await import('/src/ownership.js');
    const { getCatalogEntry, purchasePrice } = await import('/src/business-registry.js');
    const E = await import('/src/empire.js');
    L.seed(setupSeed);
    const open = L.openSpaza({ assistants: 1, cash: 0 });
    L.restoreRandom();
    L.tradeDays(1, { reputation: 50, seedWith: daySeed });
    const entry = getCatalogEntry('kota_takeaway');
    const price = purchasePrice(E.plotDef(entry.location.plotId), E.plotStatus(entry.location.plotId));
    G.money = price + 50;
    const est = Dc.purchaseEstimate(price, 0);
    const bought = L.buyKota({ setup: false });
    const equip = O.checkEquipmentPurchase('kota_takeaway', entry.equipment[0].id);
    const mark = L.noticeMark();
    const days = L.tradeDays(2, { reputation: 50, seedWith: daySeed + 1 });
    const kota = days.map(d => L.rowOf(d, 'kota_takeaway'));
    return { open: open.ok, price, est, bought: bought.ok, equip, kota, notices: L.noticesSince(mark), cash: G.money };
  }, LIB, SETUP_SEED, DAY_SEED);
  check(r.open && r.bought, 'a second business bought with almost all the cash', `R${r.price}`);
  check(r.est.coverAfter === 0, 'before buying, the estimate warns cash will not cover a day of running costs', JSON.stringify(r.est));
  check(r.equip.ok === false && r.equip.reason === 'cant_afford', 'no cash is left to equip it', r.equip.reason);
  check(r.kota.every(k => k && k.revenueCents === 0 && k.netCents < 0), 'it pays rent every day and earns nothing', r.kota.map(k => k && `R${k.netCents / 100}`).join(' '));
  check(r.kota.some(k => linesMatch(k.lines, /Running costs paid R.*rent R|Unpaid: R/)), 'the day report shows its rent paid or owed');
});

await scenario('poor_investment', async () => {
  await fresh();
  const r = await run(async (lib, setupSeed, daySeed) => {
    const L = await import(lib);
    const { G } = await import('/src/game.js');
    const E = await import('/src/empire.js');
    const Dc = await import('/src/decisions.js');
    L.seed(setupSeed);
    const open = L.openSpaza({ assistants: 1 });
    L.restoreRandom();
    const before = L.rowOf(L.tradeDays(2, { reputation: 20, seedWith: daySeed })[1], 'spaza_shop');
    const est = Dc.purchaseEstimate(1500 + 2200, 8);
    const racks = E.buyUpgrade('spaza_shop', 'storeroom_racks');
    const fridge = E.buyUpgrade('spaza_shop', 'second_fridge');
    const capital = G.business.today.capitalCents;
    const after = L.rowOf(L.tradeDays(2, { reputation: 20, seedWith: daySeed })[1], 'spaza_shop');
    return { open: open.ok, est, racks: racks.ok, fridge: fridge.ok, capital, before, after };
  }, LIB, SETUP_SEED, DAY_SEED);
  const upkeep = (x) => x?.costLines.find(c => c.key === 'upkeepCents')?.cents || 0;
  check(r.open && r.racks && r.fridge, 'racks and a second fridge bought on a quiet spaza');
  check(r.est.dailyAfterCents - r.est.dailyCents === 800, 'before buying, the estimate shows R8 a day more running costs and the cash left', JSON.stringify(r.est));
  check(upkeep(r.after) - upkeep(r.before) === 800, 'the books carry R8 a day more upkeep', `${upkeep(r.before)}c → ${upkeep(r.after)}c`);
  check(r.after.netCents === r.after.grossCents - r.after.expensesCents, 'the purchase is capital, not a loss in net profit');
  check(r.after.revenueCents - r.before.revenueCents < 3700 * 100 / 30, 'quiet trade does not pay it back within a month', `takings R${r.before.revenueCents / 100} → R${r.after.revenueCents / 100}`);
});

await scenario('maintenance_neglect', async () => {
  await fresh();
  const r = await run(async (lib, setupSeed, daySeed) => {
    const L = await import(lib);
    const E = await import('/src/empire.js');
    const Dc = await import('/src/decisions.js');
    const Eq = await import('/src/equipment.js');
    const { wearLine } = await import('/src/ui/game-panels/decision-ui.js');
    L.seed(setupSeed);
    const open = L.openSpaza({ assistants: 1 });
    L.restoreRandom();
    L.tradeDays(1, { reputation: 50, seedWith: daySeed });
    const rec = E.getBusinessRecord('spaza_shop');
    const item = rec.equipment.find(e => Eq.equipmentList('spaza_shop').find(x => x.id === e)?.wear.slows === 'service') || rec.equipment[0];
    const wear = Eq.equipmentList('spaza_shop').find(x => x.id === item).wear;
    rec.condition[item] = wear.perDay * 0.9;
    const est = Dc.wearEstimate('spaza_shop', item);
    const line = wearLine(est);
    const mark = L.noticeMark();
    L.tradeDays(1, { reputation: 50, seedWith: daySeed + 1 });
    return {
      open: open.ok, item, est, line, condition: Eq.conditionOf('spaza_shop', item),
      slow: Eq.slowFor('spaza_shop', 'service'), notices: L.noticesSince(mark), service: Eq.checkService('spaza_shop', item),
    };
  }, LIB, SETUP_SEED, DAY_SEED);
  check(r.open && r.est?.daysToBroken === 1, 'a neglected item: the estimate says it is likely to break in a day', `${r.item}: ${r.line}`);
  check(/likely to break in about 1 trading day/.test(r.line), 'the equipment card shows the warning');
  check(r.condition === 0 && r.notices.some(t => /broke down/.test(t)), 'it breaks at the next close and the player is told', r.notices.join(' | '));
  check(r.slow > 1 || r.service.ok, 'broken equipment slows work until it is serviced', `slow ×${r.slow}, service R${(r.service.costCents || 0) / 100}`);
});

await scenario('successful_recovery', async () => {
  await fresh();
  const r = await run(async (lib, setupSeed, daySeed) => {
    const L = await import(lib);
    const { G } = await import('/src/game.js');
    const D = await import('/src/distress.js');
    const E = await import('/src/empire.js');
    L.seed(setupSeed);
    const open = L.openSpaza({ assistants: 1, cash: 0 });
    L.restoreRandom();
    L.tradeDays(1, { reputation: 50, seedWith: daySeed });
    const broke = L.rowOf(L.tradeDays(1, { seedWith: daySeed + 1, eachTick: (g) => { g.money = 0; } })[0], 'spaza_shop');
    const owed = D.businessArrearsCents('spaza_shop');
    const offer = D.checkLoan();
    const loan = offer.ok ? D.takeLoan(offer.amounts[0]) : offer;
    const paid = D.payArrears('spaza_shop');
    const days = L.tradeDays(4, { reputation: 50, seedWith: daySeed + 2, eachDay: L.restockSpaza });
    const rows = days.map(d => L.rowOf(d, 'spaza_shop'));
    return {
      open: open.ok, broke, owed, loan: loan.ok, paid, rows, status: E.getBusinessRecord('spaza_shop').status,
      owedAfter: D.businessArrearsCents('spaza_shop'), cash: G.money, loanLeft: D.getLoan() ? 1 : 0,
    };
  }, LIB, SETUP_SEED, DAY_SEED);
  const net = r.rows.reduce((t, x) => t + x.netCents, 0);
  check(r.open && r.owed > 0 && r.broke?.unpaid?.billsCents > 0, 'a day without cash leaves bills owed, shown in the day report', `owed R${r.owed / 100}`);
  check(r.loan && r.paid.ok && r.paid.cleared, 'the player borrows and pays what is owed');
  check(r.status === 'operational' && r.owedAfter === 0, 'the spaza keeps trading with nothing owed', r.status);
  check(net > 0, 'four days of steady, stocked trade make a profit', `net R${net / 100} (${r.rows.map(x => `R${x.netCents / 100}`).join(', ')})`);
  check(r.cash > 0, 'cash is positive again', `R${Math.round(r.cash)}`);
});

check(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
await shutdown(failures ? 1 : 0);
