// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — estimates before decisions check (dev tool, Node, no deps)
//  Plays a fresh township game in headless Chrome and checks what the
//  player sees before deciding (docs/DECISIONS.md):
//    - stock: days left at average sales and spoilage warnings, in the
//      list and after an order
//    - price: estimated gross against the market price, and footfall
//    - hiring: wage, payroll, running costs and cash cover before and after
//    - buying: cash left and how long cash then lasts
//    - after a stock-out: the average sales leave out the time sold out
//    node tools/decisions-check.mjs [--shot out.png]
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
const SHOT = arg('shot', null);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTTP_PORT = 8990 + Math.floor(Math.random() * 100);
const CDP_PORT = 9590 + Math.floor(Math.random() * 100);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'mi-decisions-'));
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

await send('Runtime.enable');
await send('Page.enable');
await load();
await startGame(true);

// A spaza bought, equipped, stocked, staffed, open and one day traded.
console.log('setup');
const setup = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const B = await import('/src/business.js');
  const E = await import('/src/empire.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const { simulationTick } = await import('/src/simulation.js');
  const { lowStockProducts } = await import('/src/inventory.js');
  G.money += 20000;
  const entry = getCatalogEntry('spaza_shop');
  const bought = O.buyBusiness('spaza_shop').ok;
  for (const e of entry.equipment) O.buyEquipment('spaza_shop', e.id);
  for (const p of lowStockProducts(B.getBusinessDef(), G.business)) B.orderProduct(p.id, B.suggestedOrder(p.id), { quiet: true });
  while (E.getSetup('spaza_shop').steps.some(s => s.type === 'staff' && !s.done) && O.checkHire('spaza_shop').ok) O.hireStaff('spaza_shop');
  const open = O.openBusiness('spaza_shop');
  G.gameSpeed = 0;
  const day = G.day;
  for (let i = 0; i < 4000 && G.day === day; i++) simulationTick(2);
  for (let i = 0; i < 150; i++) simulationTick(2);
  return { bought, open: open.ok, reason: open.reason, day: G.day, sold: Object.values(G.business.products).reduce((s, p) => s + p.soldTotal, 0) };
});
check(setup.bought && setup.open && setup.sold > 0, 'spaza open and trading', JSON.stringify(setup));

console.log('stock estimates');
const stock = await run(async () => {
  const { G } = await import('/src/game.js');
  const Dc = await import('/src/decisions.js');
  const { openPanel } = await import('/src/ui/sheet.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const p = Object.entries(G.business.products).find(([, s]) => s.soldTotal > 0);
  const est = Dc.stockEstimate('spaza_shop', p[0]);
  const bread = G.business.products.bread;
  bread.store += 40;
  bread.batches = [...(bread.batches || []), { qty: 40, daysLeft: 1, costCents: 1550 }];
  const breadEst = Dc.stockEstimate('spaza_shop', 'bread');
  openPanel('inventory');
  await wait(600);
  const list = document.body.innerText;
  openPanel('order', 'bread', { push: true });
  await wait(600);
  const order = document.body.innerText;
  return {
    item: p[0], est, breadSpoil: breadEst.spoilUnits, breadRate: breadEst.ratePerDay,
    lasts: /Estimate: lasts about \d+ day\(s\) at your average sales/.test(list),
    spoilList: /Estimate: \d+ may spoil before they sell/.test(list),
    orderLasts: /Estimate: about \d+ day\(s\) of stock after this order/.test(order) || /No sales yet/.test(order),
    orderSpoil: /Estimate: (\d+ may spoil|none should spoil)/.test(order),
    priceGross: /Estimate per 10 customers who want it: [\d.]+ buy, earning R/.test(order),
  };
});
check(stock.est.ratePerDay > 0 && stock.est.daysLeft > 0, 'a sold product has a days-left estimate from its own sales', `${stock.item}: ${stock.est.ratePerDay.toFixed(1)}/day, ${stock.est.daysLeft.toFixed(1)} days`);
check(stock.lasts, 'inventory list shows "lasts about N days" as an estimate');
check(stock.breadRate > 0 ? stock.breadSpoil > 0 && stock.spoilList : true, 'too much bread expiring tonight shows a spoil warning', `${stock.breadSpoil} units`);
check(stock.orderLasts && stock.orderSpoil, 'order view shows days of stock and spoilage after the order');
check(stock.priceGross, 'price control shows estimated gross per 10 customers vs the market price');

const traffic = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (const id of Object.keys(G.business.products)) O.setItemPrice('spaza_shop', id, 999999);
  await wait(500);
  const text = document.body.innerText;
  const m = text.match(/about (\d+)% of the usual customers come/);
  for (const id of Object.keys(G.business.products)) O.setItemPrice('spaza_shop', id, 0);
  G.business.prices = {};
  return m ? Number(m[1]) : null;
});
check(traffic != null && traffic < 100, 'dear prices show fewer customers coming (footfall estimate)', `${traffic}%`);

console.log('hiring');
const hire = await run(async () => {
  const { G } = await import('/src/game.js');
  const E = await import('/src/empire.js');
  const { openGameSection } = await import('/src/ui/game-ui.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  G.money += 5000;
  openGameSection('employees');
  await wait(700);
  const before = E.staffOf('spaza_shop').length;
  const findHire = () => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Hire' && !b.disabled && b.offsetParent);
  findHire()?.click();
  await wait(300);
  const dialog = document.getElementById('mi-dialog')?.innerText || '';
  [...document.querySelectorAll('#mi-dialog .mi-dialog-actions button')][0]?.click();
  await wait(300);
  const afterCancel = E.staffOf('spaza_shop').length;
  findHire()?.click();
  await wait(300);
  const label = [...document.querySelectorAll('#mi-dialog .mi-dialog-actions button')].pop()?.textContent || '';
  [...document.querySelectorAll('#mi-dialog .mi-dialog-actions button')].pop()?.click();
  await wait(300);
  return { before, afterCancel, after: E.staffOf('spaza_shop').length, dialog, label };
});
check(/Wage: R.* a day/.test(hire.dialog) && /Estimate: wages at Spaza Shop R.* → R.* a day; all running costs R.* → R.* a day/.test(hire.dialog),
  'hire dialog shows the wage and payroll and running costs before and after (as estimates)', hire.dialog.split('\n').slice(0, 4).join(' | '));
check(/cash covers about \d+ → \d+ day|does not cover one day/.test(hire.dialog), 'hire dialog shows how long cash lasts before and after');
check(/: \d+ → \d+\./.test(hire.dialog), 'hire dialog shows the headcount in that role before and after');
check(hire.afterCancel === hire.before, 'cancelling hires no one');
check(hire.after === hire.before + 1 && /Hire · R/.test(hire.label), 'confirming hires one person', `${hire.before} → ${hire.after}`);

console.log('purchases');
const buy = await run(async () => {
  const { G } = await import('/src/game.js');
  const R = await import('/src/resale.js');
  const E = await import('/src/empire.js');
  const { openPanel } = await import('/src/ui/sheet.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const id = E.getBusinessRecord('spaza_shop').equipment[0];
  R.sellEquipment('spaza_shop', id);
  G.money += 5000;
  openPanel('business', 'spaza_shop');
  await wait(700);
  const btn = [...document.querySelectorAll('button')].find(b => /^Buy R/.test(b.textContent.trim()) && b.offsetParent);
  btn?.click();
  await wait(300);
  const dialog = document.getElementById('mi-dialog')?.innerText || '';
  [...document.querySelectorAll('#mi-dialog .mi-dialog-actions button')].pop()?.click();
  await wait(300);
  return { dialog, owned: E.getBusinessRecord('spaza_shop').equipment.includes(id) };
});
check(/This costs R/.test(buy.dialog) && /You will have R.* left/.test(buy.dialog) && /cash then covers about \d+ day/.test(buy.dialog),
  'equipment purchase shows the cost, cash left and how long cash then lasts', buy.dialog.split('\n').join(' | '));
check(buy.owned, 'confirming buys it');

const fit = await run(async () => {
  const { confirmPurchase } = await import('/src/ui/game-panels/decision-ui.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const done = confirmPurchase({ title: 'T', intro: 'I', costRands: 100, upkeepPerDay: 25, confirmLabel: 'OK' });
  await wait(200);
  const dialog = document.getElementById('mi-dialog')?.innerText || '';
  [...document.querySelectorAll('#mi-dialog .mi-dialog-actions button')][0]?.click();
  return { dialog, result: await done };
});
check(/running costs R.* a day/.test(fit.dialog) && fit.result === false, 'a purchase with upkeep counts the new running cost; cancel buys nothing');

console.log('estimates after a stock-out');
const out = await run(async () => {
  const { G } = await import('/src/game.js');
  const Dc = await import('/src/decisions.js');
  const { simulationTick } = await import('/src/simulation.js');
  const [id, s] = Object.entries(G.business.products).find(([k, x]) => k !== 'bread' && x.soldTotal > 0 && x.shelf + x.store > 0);
  const kept = { shelf: s.shelf, store: s.store, batches: s.batches };
  const before = s.inStock?.ticks || 0;
  Object.assign(s, { shelf: 0, store: 0, batches: [] });
  for (let i = 0; i < 300; i++) simulationTick(1);
  const during = s.inStock?.ticks || 0;
  Object.assign(s, kept);
  const est = Dc.stockEstimate('spaza_shop', id);
  return { id, before, during, rate: est.ratePerDay, naive: s.soldTotal / Dc.daysTraded('spaza_shop'), from: s.inStock?.from };
});
check(out.during === out.before, 'time sold out is not counted as time in stock', `${out.id}: ${out.before} → ${out.during} ticks`);
check(out.rate > out.naive, 'the average leaves out the time it was sold out', `${out.rate.toFixed(2)} vs ${out.naive.toFixed(2)} a day over all days`);

check(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
if (SHOT) {
  await run(async () => {
    const { openGameSection } = await import('/src/ui/game-ui.js');
    openGameSection('inventory');
    await new Promise(r => setTimeout(r, 700));
  });
  const s = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(SHOT, Buffer.from(s.result.data, 'base64'));
  console.log(`  screenshot ${SHOT}`);
}
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
await shutdown(failures ? 1 : 0);
