// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — selling back check (dev tool, Node, no deps)
//  Plays a fresh township game in headless Chrome and checks selling
//  stock and equipment back (docs/FINANCE.md, "Selling back"):
//    - only stock that does not spoil goes back, for the amount shown
//    - the books: a purchase return for stock, a capital return for
//      equipment; stock held still reconciles
//    - selling equipment from an open business closes it until bought again
//    - the business panel and the stock dialog
//    - everything survives a save and reload
//    node tools/resale-check.mjs [--shot out.png]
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
const profile = mkdtempSync(join(tmpdir(), 'mi-resale-'));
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

// A Kota takeaway bought, equipped, stocked, staffed and open.
console.log('setup');
const setup = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const F = await import('/src/food.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const { simulationTick } = await import('/src/simulation.js');
  const { getRoomInstances } = await import('/src/map.js');
  const E = await import('/src/empire.js');
  G.gameSpeed = 0;
  G.money += 60000;
  const entry = getCatalogEntry('kota_takeaway');
  G.world.plots[entry.location.plotId] = 'available';
  const unlock = entry.unlock;
  entry.unlock = {};
  const bought = O.buyBusiness('kota_takeaway').ok;
  entry.unlock = unlock;
  for (const e of entry.equipment) O.buyEquipment('kota_takeaway', e.id);
  F.restockLowIngredients('kota_takeaway');
  while (O.checkHire('kota_takeaway').ok && E.getSetup('kota_takeaway').steps.some(s => s.type === 'staff' && !s.done)) O.hireStaff('kota_takeaway');
  for (let n = 0; n < 30000 && getRoomInstances().some(r => r.premisesOf && r.constructionProgress < 1); n++) simulationTick(4);
  const open = O.openBusiness('kota_takeaway');
  return { bought, open: open.ok, reason: open.reason, todo: E.getSetup('kota_takeaway').steps.filter(s => !s.done).map(s => s.type + ':' + (s.id || s.role || '')) };
});
check(setup.bought && setup.open, 'Kota takeaway bought and open', `${setup.reason || ''} ${setup.todo.join(',')}`);

console.log('selling stock back');
const stock = await run(async () => {
  const { G } = await import('/src/game.js');
  const R = await import('/src/resale.js');
  const E = await import('/src/empire.js');
  const { DISTRESS, KOTA_BUSINESS } = await import('/src/business-config.js');
  const L = E.ledgerFor('kota_takeaway');
  const def = E.resolveBusinessDef('kota_takeaway');
  const list = R.stockResaleList('kota_takeaway');
  const perishable = new Set((def.allIngredients || def.ingredients).filter(g => g.shelfLifeDays).map(g => g.id));
  const before = {
    cash: Math.round(G.money * 100), held: E.stockValueCents(def, L),
    bought: L.today.purchasesCents, cogs: L.today.cogsCents, lifeBought: L.lifetime.purchasesCents, lifeCogs: L.lifetime.cogsCents,
  };
  const pick = list.slice(0, 1).map(x => x.id);
  const check = R.checkSellStock('kota_takeaway', pick);
  const res = R.sellStock('kota_takeaway', pick);
  const after = {
    cash: Math.round(G.money * 100), held: E.stockValueCents(def, L),
    bought: L.today.purchasesCents, cogs: L.today.cogsCents, lifeBought: L.lifetime.purchasesCents, lifeCogs: L.lifetime.cogsCents,
  };
  const left = pick.map(id => L.ingredients[id].store);
  return {
    ids: list.map(x => x.id), anyPerishable: list.some(x => perishable.has(x.id)), share: DISTRESS.resale.stockShare,
    check, res, before, after, left, kota: !!KOTA_BUSINESS,
  };
});
check(stock.ids.length > 0 && !stock.anyPerishable, 'only stock that does not spoil can go back', stock.ids.join(','));
check(stock.res.ok && stock.after.cash - stock.before.cash === stock.check.valueCents, 'cash rises by exactly the amount shown', `+${stock.check.valueCents}c`);
check(stock.check.valueCents === Math.floor(stock.check.items.reduce((s, x) => s + x.valueCents, 0)), 'the amount is the sum of the items');
check(stock.left.every(n => n === 0), 'the items sold are gone from the storeroom');
check(stock.before.held - stock.after.held === stock.check.costCents, 'stock held fell by what it cost');
check(stock.before.bought - stock.after.bought === stock.res.proceedsCents && stock.after.cogs - stock.before.cogs === stock.check.costCents - stock.res.proceedsCents,
  'booked as a purchase return: refund off stock bought, the loss in cost of goods');
check(stock.after.held === stock.after.lifeBought - stock.after.lifeCogs - (stock.before.lifeBought - stock.before.lifeCogs - stock.before.held),
  'stock held = bought − cost of goods still reconciles');

console.log('selling equipment back');
const eq = await run(async () => {
  const { G } = await import('/src/game.js');
  const R = await import('/src/resale.js');
  const O = await import('/src/ownership.js');
  const E = await import('/src/empire.js');
  const rec = E.getBusinessRecord('kota_takeaway');
  const id = rec.equipment[0];
  rec.condition = { ...(rec.condition || {}), [id]: 50 };
  const L = E.ledgerFor('kota_takeaway');
  const cash0 = Math.round(G.money * 100);
  const capital0 = L.today.capitalCents;
  const setup0 = rec.costs.setupCents;
  const check = R.checkSellEquipment('kota_takeaway', id);
  const res = R.sellEquipment('kota_takeaway', id);
  const reopen = O.checkOpen('kota_takeaway');
  return {
    id, check, res, cash: Math.round(G.money * 100) - cash0, capital: L.today.capitalCents - capital0,
    setup: setup0 - rec.costs.setupCents, status: rec.status, owned: rec.equipment.includes(id),
    condition: rec.condition?.[id], reopen: reopen.reason, missing: (reopen.missing || []).map(s => s.id),
  };
});
check(eq.check.valueCents === Math.round(eq.check.priceCents * 0.4 * 0.5), '40% of the price at 50% condition', `${eq.check.valueCents}c of ${eq.check.priceCents}c`);
check(eq.res.ok && eq.cash === eq.check.valueCents, 'cash rises by exactly the amount shown');
check(eq.capital === -eq.check.valueCents, 'booked as a capital return, not takings');
check(eq.setup === eq.check.priceCents, 'what was invested drops by its price');
check(!eq.owned && eq.condition === undefined, 'the item is gone');
check(eq.check.closes && eq.status === 'closed', 'selling from an open business closes it (equipment is needed to trade)');
check(eq.reopen === 'needs_equipment' && eq.missing[0] === eq.id, 'it cannot reopen until the item is bought again', eq.reopen);

// The business panel while it is missing an item.
const ui = await run(async () => {
  const { openPanel } = await import('/src/ui/sheet.js');
  openPanel('business', 'kota_takeaway');
  await new Promise(r => setTimeout(r, 700));
  const text = document.querySelector('.mi-sheet, #mi-sheet, .mi-panel')?.innerText || document.body.innerText;
  return { sold: /\bSold\b/.test(text), buy: /Buy R/.test(text), reason: /Buy back the .+ to reopen/.test(text), sellStock: text.includes('Sell stock back'), sell: /Sell R/.test(text) };
});
check(ui.sold && ui.buy && ui.reason && ui.sellStock && ui.sell, 'panel shows the sold item with Buy, the reopen reason, Sell buttons and Sell stock back', JSON.stringify(ui));
if (SHOT) {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(SHOT, Buffer.from(s.result.data, 'base64'));
  console.log(`  screenshot ${SHOT}`);
}

const rebuy = await run(async (id) => {
  const O = await import('/src/ownership.js');
  const bought = O.buyEquipment('kota_takeaway', id).ok;
  return { bought, open: O.openBusiness('kota_takeaway').ok };
}, eq.id);
check(rebuy.bought && rebuy.open, 'bought again, it reopens');

console.log('stock dialog');
const dialog = await run(async () => {
  const { G } = await import('/src/game.js');
  const R = await import('/src/resale.js');
  const { openSellStockDialog } = await import('/src/ui/game-panels/resale-ui.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const list = R.stockResaleList('kota_takeaway');
  const cash0 = Math.round(G.money * 100);
  const done = openSellStockDialog('kota_takeaway');
  await wait(200);
  const box = document.getElementById('mi-dialog');
  const rows = [...box.querySelectorAll('.mi-loan-options button')];
  rows[0]?.click();
  await wait(50);
  const total = box.querySelector('.mi-dialog-body').innerText;
  const kept = list[0];
  const expected = list.slice(1).reduce((s, x) => s + x.valueCents, 0);
  [...box.querySelectorAll('.mi-dialog-actions button')].pop().click();
  await done;
  return { rows: rows.length, listed: list.length, total, gained: Math.round(G.money * 100) - cash0, expected, keptLeft: R.stockResaleList('kota_takeaway').some(x => x.id === kept.id) };
});
check(dialog.rows === dialog.listed && dialog.rows > 0, 'dialog lists every item that can go back', `${dialog.rows}`);
check(/You get R.* for stock that cost R/.test(dialog.total), 'dialog shows the total and what it cost before agreeing');
check(dialog.gained === dialog.expected && dialog.keptLeft, 'an item tapped out is kept; the rest sold for the amount shown', `${dialog.gained} vs ${dialog.expected}`);

console.log('save and reload');
const keep = (s) => ({ equipment: [...s.equipment].sort(), status: s.status });
const state = async () => {
  const E = await import('/src/empire.js');
  const r = E.getBusinessRecord('kota_takeaway');
  const L = E.ledgerFor('kota_takeaway');
  return { equipment: r.equipment, status: r.status, purchases: L.today.purchasesCents, capital: L.today.capitalCents };
};
const before = await run(state);
await run(async () => (await import('/src/save.js')).saveNow('resale-check'));
await send('Page.reload');
await sleep(2500);
await startGame(false);
await run(async () => { (await import('/src/game.js')).G.gameSpeed = 0; });
const after = await run(state);
check(JSON.stringify(keep(before)) === JSON.stringify(keep(after)) && after.purchases === before.purchases && after.capital === before.capital,
  'equipment, status and the day\'s refunds unchanged after reload', `${JSON.stringify(before)} → ${JSON.stringify(after)}`);

check(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
await shutdown(failures ? 1 : 0);
