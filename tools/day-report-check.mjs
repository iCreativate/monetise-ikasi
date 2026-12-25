// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — end-of-day report check (dev tool, Node, no deps)
//  Plays a fresh township game in headless Chrome and checks the day
//  report (docs/FINANCE.md, "End-of-day report"):
//    - lost sales are counted by reason for the day and match the total
//    - the day close announces the result and the Businesses panel opens
//      the report with actual takings, costs, profit and customers
//    - a day without cash shows the unpaid bills and wages
//    - lost reasons and the unpaid note survive a save and reload
//    node tools/day-report-check.mjs [--shot out.png]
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
const profile = mkdtempSync(join(tmpdir(), 'mi-dayreport-'));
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

// A spaza bought, equipped, stocked, staffed, open and one day traded,
// with half the products left empty so some customers leave.
console.log('a day traded');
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
  const low = lowStockProducts(B.getBusinessDef(), G.business);
  const keepEmpty = Math.floor(low.length / 2);
  for (const p of low.slice(keepEmpty)) B.orderProduct(p.id, B.suggestedOrder(p.id), { quiet: true });
  while (E.getSetup('spaza_shop').steps.some(s => s.type === 'staff' && !s.done) && O.checkHire('spaza_shop').ok) O.hireStaff('spaza_shop');
  let open = O.openBusiness('spaza_shop');
  if (!open.ok) {
    // Opening needs a little of everything and the minimum stock value:
    // fill the stocked half's storerooms rather than the empty items.
    for (const p of low.slice(keepEmpty)) B.orderProduct(p.id, B.orderLimits(p.id).maxQty, { quiet: true });
    for (const p of low.slice(0, keepEmpty)) B.orderProduct(p.id, 1, { quiet: true });
    open = O.openBusiness('spaza_shop');
  }
  G.gameSpeed = 0;
  for (let d = 0; d < 2; d++) {
    const day = G.day;
    for (let i = 0; i < 4000 && G.day === day; i++) simulationTick(2);
  }
  const y = G.business.yesterday;
  const notices = (G.notices?.items || []).map(n => n.text);
  return {
    bought, open: open.ok, reason: open.reason, closedDay: G.day - 1,
    lostSales: y.lostSales, lostBy: y.lostBy || {}, unpaid: y.unpaid || null, sales: y.sales,
    toast: notices.find(t => t.startsWith(`Day ${G.day - 1} closed: net`)) || null,
  };
});
const lostSum = Object.values(setup.lostBy).reduce((s, n) => s + n, 0);
check(setup.bought && setup.open, 'spaza open and trading', JSON.stringify({ open: setup.open, reason: setup.reason, sales: setup.sales }));
check(lostSum === setup.lostSales, 'lost sales by reason add up to the day\'s lost sales', `${JSON.stringify(setup.lostBy)} = ${setup.lostSales}`);
check(setup.lostSales > 0, 'empty products lose some sales', `${setup.lostSales}`);
check(setup.unpaid && setup.unpaid.billsCents === 0 && !setup.unpaid.wagesUnpaid, 'a paid day notes nothing unpaid', JSON.stringify(setup.unpaid));
check(!!setup.toast, 'the day close announces the day\'s net result', setup.toast || 'no toast');

console.log('the report');
const report = await run(async (closedDay) => {
  const { openGameSection } = await import('/src/ui/game-ui.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  openGameSection('businesses');
  await wait(700);
  const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === `Day ${closedDay} report` && b.offsetParent);
  btn?.click();
  await wait(300);
  const text = document.getElementById('mi-dialog')?.innerText || '';
  document.querySelector('#mi-dialog .mi-dialog-actions button')?.click();
  await wait(200);
  return { button: !!btn, text };
}, setup.closedDay);
check(report.button, 'Businesses panel has a "Day N report" button');
check(new RegExp(`Actual results for day ${setup.closedDay}`).test(report.text), 'report is labelled as actual results for that day');
check(/Takings R.* − cost of goods R.* = gross R/.test(report.text) && /Running costs paid R.*: .*wages R/.test(report.text) && /Net profit -?R/.test(report.text),
  'report shows takings, cost of goods, running cost lines and net profit');
check(/Customers served \d+ · lost \d+/.test(report.text) && /\d+ × /.test(report.text), 'report shows customers served and lost sales by reason');
check(/Cash now R/.test(report.text), 'report shows cash now');

console.log('a day without cash');
const broke = await run(async () => {
  const { G } = await import('/src/game.js');
  const { simulationTick } = await import('/src/simulation.js');
  const { dayReport } = await import('/src/day-report.js');
  const { openDayReport } = await import('/src/ui/game-panels/day-report-ui.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const day = G.day;
  for (let i = 0; i < 8000 && G.day === day; i++) { G.money = 0; simulationTick(1); }
  const r = dayReport();
  openDayReport();
  await wait(300);
  const text = document.getElementById('mi-dialog')?.innerText || '';
  document.querySelector('#mi-dialog .mi-dialog-actions button')?.click();
  return { unpaid: r.rows[0].report.unpaid, text };
});
check(broke.unpaid && broke.unpaid.billsCents > 0 && broke.unpaid.wagesUnpaid, 'a day the bills cannot be paid notes the unpaid bills and wages', JSON.stringify(broke.unpaid));
check(/Unpaid: R.* of today's bills could not be paid, so they are not in net profit\. Spaza Shop owes R.* in total\./.test(broke.text) && /Wages went unpaid/.test(broke.text),
  'report shows the unpaid bills, the total owed and unpaid wages');

console.log('save and reload');
const keep = async () => {
  const { G } = await import('/src/game.js');
  return JSON.stringify({ lostBy: G.business.yesterday.lostBy || {}, unpaid: G.business.yesterday.unpaid || null, today: G.business.today.lostBy || {} });
};
const before = await run(keep);
await run(async () => (await import('/src/save.js')).saveNow('day-report-check'));
await send('Page.reload');
await sleep(2500);
await startGame(false);
await run(async () => { (await import('/src/game.js')).G.gameSpeed = 0; });
const after = await run(keep);
check(before === after, 'lost reasons and the unpaid note unchanged after reload', `${before} → ${after}`);

check(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
if (SHOT) {
  await run(async () => {
    const { openDayReport } = await import('/src/ui/game-panels/day-report-ui.js');
    openDayReport();
    await new Promise(r => setTimeout(r, 500));
  });
  const s = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(SHOT, Buffer.from(s.result.data, 'base64'));
  console.log(`  screenshot ${SHOT}`);
}
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
await shutdown(failures ? 1 : 0);
