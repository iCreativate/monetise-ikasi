// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — staff workload and equipment wear check (dev tool)
//  Plays a fresh township game in headless Chrome and checks:
//    - how busy each staff role was while open is counted for the day,
//      shown on employee cards and in the day report
//    - an overstaffed spaza shows staff idle most of the day
//    - Kota kitchen roles get a busy share too
//    - equipment cards estimate when an item slows work and breaks, and
//      the estimate matches the wear rules
//    - staff time survives a save and reload
//    node tools/workload-check.mjs [--shot out.png]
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
const profile = mkdtempSync(join(tmpdir(), 'mi-workload-'));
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

// A spaza with every assistant it can take, open and trading two slow days
// (low reputation, few customers): more staff than the trade needs.
console.log('an overstaffed spaza');
const spaza = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const B = await import('/src/business.js');
  const E = await import('/src/empire.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const { simulationTick } = await import('/src/simulation.js');
  const { lowStockProducts } = await import('/src/inventory.js');
  G.money += 40000;
  const entry = getCatalogEntry('spaza_shop');
  O.buyBusiness('spaza_shop');
  for (const e of entry.equipment) O.buyEquipment('spaza_shop', e.id);
  for (const p of lowStockProducts(B.getBusinessDef(), G.business)) B.orderProduct(p.id, B.suggestedOrder(p.id), { quiet: true });
  for (let i = 0; i < 8 && O.checkHire('spaza_shop').ok; i++) O.hireStaff('spaza_shop');
  for (const role of Object.keys(B.getBusinessDef().staff)) {
    for (let i = 0; i < 2 && O.checkHire('spaza_shop', role).ok; i++) O.hireStaff('spaza_shop', role);
  }
  const open = O.openBusiness('spaza_shop');
  G.gameSpeed = 0;
  const rep = G.reputation;
  for (let d = 0; d < 2; d++) {
    const day = G.day;
    for (let i = 0; i < 4000 && G.day === day; i++) { G.reputation = 5; simulationTick(2); }
  }
  G.reputation = rep;
  for (let i = 0; i < 120; i++) simulationTick(2);
  return {
    open: open.ok, reason: open.reason, staff: E.staffOf('spaza_shop').map(a => a.roleKey),
    work: G.business.yesterday.work || {}, today: G.business.today.work || {},
  };
});
const spazaRoles = [...new Set(spaza.staff)];
const shares = Object.values(spaza.work).map(w => w.busyTicks / w.staffTicks);
check(spaza.open && spaza.staff.length >= 2, 'spaza open with several staff', `${spaza.reason || ''} ${spaza.staff.join(',')}`);
check(spazaRoles.every(r => spaza.work[r]?.staffTicks > 0), 'every hired role has staff time for the day', JSON.stringify(spaza.work));
check(shares.every(s => s >= 0 && s <= 1), 'busy share between 0 and 100%', shares.map(s => Math.round(s * 100) + '%').join(' '));
check(shares.some(s => s < 0.3), 'overstaffed: at least one role idle most of the day', shares.map(s => Math.round(s * 100) + '%').join(' '));
check(Object.keys(spaza.today).length > 0, 'today counts again from the new day');

console.log('where the player sees it');
const seen = await run(async () => {
  const { openGameSection } = await import('/src/ui/game-ui.js');
  const { openDayReport } = await import('/src/ui/game-panels/day-report-ui.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  openGameSection('employees');
  await wait(700);
  const employees = document.body.innerText;
  openDayReport();
  await wait(300);
  const report = document.getElementById('mi-dialog')?.innerText || '';
  document.querySelector('#mi-dialog .mi-dialog-actions button')?.click();
  return { employees, report };
});
check(/Busy \d+% of open time today: (idle most of the day|steadily busy|barely a pause)/.test(seen.employees), 'employee cards show how busy they are today');
check(/: busy \d+% of the open day, idle most of the day/.test(seen.report), 'day report names the idle role', (seen.report.match(/.*busy \d+%.*/g) || []).join(' | '));

console.log('equipment wear estimate');
const wear = await run(async () => {
  const { G } = await import('/src/game.js');
  const E = await import('/src/empire.js');
  const Dc = await import('/src/decisions.js');
  const { openPanel } = await import('/src/ui/sheet.js');
  const { MAINTENANCE } = await import('/src/business-config.js');
  const { wearOf } = await import('/src/maintenance.js');
  const { equipmentDef } = await import('/src/equipment.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const rec = E.getBusinessRecord('spaza_shop');
  const [a, b] = rec.equipment;
  rec.condition[a] = 90;
  rec.condition[b] = 8;
  const estA = Dc.wearEstimate('spaza_shop', a);
  const estB = Dc.wearEstimate('spaza_shop', b);
  const w = wearOf(equipmentDef('spaza_shop', b));
  const rate = w.perDay + w.perSale * estB.salesPerDay;
  openPanel('business', 'spaza_shop');
  await wait(700);
  const text = document.body.innerText;
  return { estA, estB, rate, wornBelow: MAINTENANCE.wornBelow, text };
});
check(wear.estA.daysToWorn > 0 && wear.estA.daysToBroken > wear.estA.daysToWorn, 'a good item: slows work before it breaks', JSON.stringify(wear.estA));
check(wear.estB.daysToWorn === 0 && wear.estB.daysToBroken === Math.ceil(8 / wear.rate - 1e-9), 'a worn item: days to break follow the wear rules', `${wear.estB.daysToBroken} at ${wear.rate.toFixed(2)}/day`);
check(/Estimate: slows work in about \d+ and likely to break in about \d+ trading day\(s\) at your average sales/.test(wear.text), 'equipment card shows when a good item slows and breaks');
check(/Estimate: likely to break in about \d+ trading day\(s\) at your average sales .*A service restores it\./.test(wear.text), 'equipment card warns when a worn item will break');

console.log('Kota kitchen');
const kota = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const F = await import('/src/food.js');
  const E = await import('/src/empire.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const { simulationTick } = await import('/src/simulation.js');
  const { getRoomInstances } = await import('/src/map.js');
  G.money += 60000;
  const entry = getCatalogEntry('kota_takeaway');
  G.world.plots[entry.location.plotId] = 'available';
  const unlock = entry.unlock;
  entry.unlock = {};
  O.buyBusiness('kota_takeaway');
  entry.unlock = unlock;
  for (const e of entry.equipment) O.buyEquipment('kota_takeaway', e.id);
  F.restockLowIngredients('kota_takeaway');
  while (O.checkHire('kota_takeaway').ok && E.getSetup('kota_takeaway').steps.some(s => s.type === 'staff' && !s.done)) O.hireStaff('kota_takeaway');
  for (let n = 0; n < 30000 && getRoomInstances().some(r => r.premisesOf && r.constructionProgress < 1); n++) simulationTick(4);
  const open = O.openBusiness('kota_takeaway');
  for (let i = 0; i < 250; i++) simulationTick(2);
  return { open: open.ok, reason: open.reason, roles: E.staffOf('kota_takeaway').map(a => a.roleKey), work: E.ledgerFor('kota_takeaway').today.work || {} };
});
const kotaShares = Object.values(kota.work).map(w => w.busyTicks / w.staffTicks);
check(kota.open && [...new Set(kota.roles)].every(r => kota.work[r]?.staffTicks > 0), 'every Kota role has staff time while open', `${kota.reason || ''} ${JSON.stringify(kota.work)}`);
check(kotaShares.every(s => s >= 0 && s <= 1), 'Kota busy shares between 0 and 100%', kotaShares.map(s => Math.round(s * 100) + '%').join(' '));

console.log('save and reload');
const keep = async () => {
  const { G } = await import('/src/game.js');
  const round = (w) => Object.fromEntries(Object.entries(w || {}).map(([k, v]) => [k, [Math.round(v.staffTicks), Math.round(v.busyTicks)]]));
  return { y: JSON.stringify(round(G.business.yesterday.work)), t: round(G.business.today.work) };
};
const before = await run(keep);
await run(async () => (await import('/src/save.js')).saveNow('workload-check'));
await send('Page.reload');
await sleep(2500);
await startGame(false);
await run(async () => { (await import('/src/game.js')).G.gameSpeed = 0; });
const after = await run(keep);
// The game trades on for a moment after the reload, so today can only grow.
const grew = Object.entries(before.t).every(([k, [st, b]]) => after.t[k] && after.t[k][0] >= st && after.t[k][1] >= b);
check(before.y === after.y && grew, 'yesterday\'s staff time unchanged and today\'s kept after reload', `${before.y} → ${after.y}; ${JSON.stringify(before.t)} → ${JSON.stringify(after.t)}`);

check(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
if (SHOT) {
  await run(async () => {
    const { openPanel } = await import('/src/ui/sheet.js');
    openPanel('business', 'spaza_shop');
    await new Promise(r => setTimeout(r, 700));
  });
  const s = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(SHOT, Buffer.from(s.result.data, 'base64'));
  console.log(`  screenshot ${SHOT}`);
}
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
await shutdown(failures ? 1 : 0);
