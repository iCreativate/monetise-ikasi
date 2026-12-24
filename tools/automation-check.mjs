// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — automation check (dev tool, Node, no deps)
//  Plays a fresh township game in headless Chrome and checks the
//  automation tiers in the live game (docs/AUTOMATION.md):
//    - tiers are bought in order with game Rand; requirements apply
//    - Basic: a job left by a quit is filled at the next day close
//    - Smart: worn equipment is serviced and low stock reordered,
//      within the daily limit and never below the reserve
//    - Advanced: an extra hire only with lost customers, profit and a
//      free workstation
//    - one business until Multi-Branch; closed businesses and a paused
//      switch do nothing
//    - automation state survives a save and reload; no console errors
//    node tools/automation-check.mjs [--shot out.png]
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
const HTTP_PORT = 8890 + Math.floor(Math.random() * 100);
const CDP_PORT = 9490 + Math.floor(Math.random() * 100);
const STEP_DT = 4;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'mi-automation-'));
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

const startGame = async (clear) => {
  await run(async (wipe) => {
    if (wipe) localStorage.clear();
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const play = document.getElementById('mi-play-btn');
    for (let i = 0; i < 300 && play && play.disabled; i++) await wait(100);
    play?.click();
    await wait(900);
    // Hidden once a save is restored; clicking it then would begin a new run.
    if (document.getElementById('mission-modal')?.style.display !== 'none') document.getElementById('mission-start-btn')?.click();
    await wait(600);
  }, clear);
};

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/` });
await sleep(2500);
await startGame(true);
const rand = c => `R${(c / 100).toFixed(2)}`;

// ─── Buying tiers ───────────────────────────────────────────
console.log('buying');
const buy = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const B = await import('/src/business.js');
  const A = await import('/src/automation.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  G.gameSpeed = 0;
  G.money += 300000;
  const id = 'spaza_shop';
  const out = { noBusiness: A.checkAutomationPurchase().reason };
  O.buyBusiness(id);
  for (const e of getCatalogEntry(id).equipment) O.buyEquipment(id, e.id);
  for (const p of B.getBusinessDef().products) B.orderProduct(p.id, p.reorderQty, { quiet: true });
  O.hireStaff(id, 'shop_assistant');
  O.hireStaff(id, 'shop_assistant');
  out.opened = O.openBusiness(id).ok;
  const before = G.money;
  const r1 = A.buyAutomationTier();
  out.tier1 = r1.ok && A.getAutomationStatus().tier === 1;
  out.paid = Math.round((before - G.money) * 100);
  out.cost = r1.costCents;
  out.logged = G.empire.log.some(t => t.kind === 'automation' && t.amountCents === -r1.costCents);
  out.levelGate = A.checkAutomationPurchase().reason;
  G.progress.bonusXp = (G.progress.bonusXp || 0) + 1e7;
  out.tier2 = A.buyAutomationTier().ok;
  out.tier3 = A.buyAutomationTier().ok;
  out.ownsGate = A.checkAutomationPurchase().reason;
  out.covered = A.getAutomationStatus().covered;
  return out;
});
console.log('  ', JSON.stringify(buy));
check(buy.noBusiness === 'owns', 'no automation before owning a business', buy.noBusiness);
check(buy.tier1 && buy.paid === buy.cost && buy.logged, 'Basic Staff Automation bought once with game Rand', rand(buy.paid));
check(buy.levelGate === 'level', 'Smart Operations needs a higher player level', buy.levelGate);
check(buy.tier2 && buy.tier3, 'Smart Operations and Advanced Business bought in order');
check(buy.ownsGate === 'owns', 'Multi-Branch needs a second business', buy.ownsGate);
check(buy.covered.join() === 'spaza_shop', 'automation covers the open spaza');

// ─── Basic: a quit is refilled at the next day close ────────
console.log('basic staff');
const basic = await run(async (stepDt) => {
  const { G } = await import('/src/game.js');
  const { simulationTick } = await import('/src/simulation.js');
  const { getRoomInstances } = await import('/src/map.js');
  const B = await import('/src/business.js');
  const E = await import('/src/empire.js');
  const A = await import('/src/automation.js');
  const building = () => getRoomInstances().some(r => r.premisesOf && r.constructionProgress < 1);
  for (let i = 0; i < 20000 && building(); i++) simulationTick(stepDt);
  const quitter = E.staffOf('spaza_shop')[1];
  const out = { quitter: quitter.name };
  // The same two steps as the payroll quit at day close.
  B.removeStaff(quitter);
  A.recordVacancy('spaza_shop', quitter.roleKey, quitter.name);
  out.after = E.staffOf('spaza_shop').length;
  out.vacancies = A.getAutomationStatus().vacancies;
  const day = G.day;
  for (let i = 0; i < 3000 && G.day === day; i++) simulationTick(stepDt);
  out.staff = E.staffOf('spaza_shop').map(a => `${a.name}:${a.roleKey}`);
  out.last = A.getAutomationStatus().last;
  out.vacanciesAfter = A.getAutomationStatus().vacancies;
  return out;
}, STEP_DT);
console.log('  ', JSON.stringify(basic));
check(basic.after === 1 && basic.vacancies === 1, 'a quit leaves one job open');
check(basic.staff.length === 2 && basic.vacanciesAfter === 0, 'the job is filled at the next day close', basic.staff.join(', '));
check(!basic.staff.some(s => s.startsWith(`${basic.quitter}:`)), 'by someone new, not the person who quit');
check(basic.last?.actions.some(t => t.includes('fill a job left empty')), 'automation status reports the hire', basic.last?.actions.join(' | '));

// ─── Smart: service and restock within the limits ───────────
console.log('smart operations');
const smart = await run(async () => {
  const { G } = await import('/src/game.js');
  const B = await import('/src/business.js');
  const E = await import('/src/empire.js');
  const A = await import('/src/automation.js');
  const EQ = await import('/src/equipment.js');
  const out = {};
  const rec = E.getBusinessRecord('spaza_shop');
  const item = EQ.equipmentList('spaza_shop')[0];
  out.item = item.name;
  const drain = () => {
    rec.condition[item.id] = 40;
    for (const s of Object.values(G.business.products)) { s.store = 0; s.shelf = Math.min(s.shelf, 1); }
  };
  // Plenty of room: the limit is the daily budget.
  drain();
  A.setAutomation({ budgetCents: 500000, reserveCents: 100000 });
  const cash0 = Math.round(G.money * 100);
  const r1 = A.runAutomation();
  out.serviced = EQ.conditionOf('spaza_shop', item.id);
  out.spent1 = r1.spentCents;
  out.cashDrop1 = cash0 - Math.round(G.money * 100);
  out.low1 = B.getBusinessDef().products.filter(p => G.business.products[p.id].store === 0).length;
  out.actions1 = r1.actions;
  // A small limit: spending stops at the limit.
  drain();
  A.setAutomation({ budgetCents: 25000 });
  const r2 = A.runAutomation();
  out.spent2 = r2.spentCents;
  out.held2 = r2.heldBack;
  // Cash just above the reserve: nothing below the reserve is spent.
  drain();
  A.setAutomation({ budgetCents: 500000, reserveCents: 100000 });
  const keep = G.money;
  G.money = 1005;
  const r3 = A.runAutomation();
  out.spent3 = r3.spentCents;
  out.cash3 = G.money;
  out.held3 = r3.heldBack;
  G.money = keep;
  // Paused: nothing happens.
  A.setAutomation({ on: false });
  out.paused = A.runAutomation();
  A.setAutomation({ on: true });
  return out;
});
console.log('  ', JSON.stringify(smart));
check(smart.serviced === 100, `worn ${smart.item} serviced`);
check(smart.spent1 > 0 && smart.spent1 === smart.cashDrop1 && smart.low1 === 0, 'every low product reordered; spend matches the cash taken', rand(smart.spent1));
check(smart.spent2 <= 25000 && smart.held2 === 'budget', 'a R250 limit caps the day\'s spending', rand(smart.spent2));
check(smart.spent3 <= 500 && smart.cash3 >= 1000 && smart.held3 === 'reserve', 'never spends below the R1 000 reserve', `cash R${smart.cash3}`);
check(smart.paused === null, 'paused automation does nothing');

// ─── Advanced and Multi-Branch at the Kota ──────────────────
console.log('advanced and multi-branch');
const adv = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const F = await import('/src/food.js');
  const E = await import('/src/empire.js');
  const A = await import('/src/automation.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const id = 'kota_takeaway';
  G.world.plots.plot_kota = 'available';
  const entry = getCatalogEntry(id);
  const unlock = entry.unlock;
  entry.unlock = {};
  O.buyBusiness(id);
  entry.unlock = unlock;
  for (const e of entry.equipment) O.buyEquipment(id, e.id);
  F.restockLowIngredients(id);
  O.hireStaff(id, 'kota_cook');
  O.openBusiness(id);
  const out = {};
  const busy = () => {
    const L = E.ledgerFor(id);
    L.yesterday = { ...L.yesterday, lostSales: 6 };
    L.history = [1, 2, 3].map(day => ({ day, netCents: 5000 }));
  };
  busy();
  out.coveredOne = A.getAutomationStatus().covered;
  out.notCovered = (A.runAutomation()?.businesses || []).includes(id);
  out.tier4 = A.buyAutomationTier().ok;
  out.coveredAll = A.getAutomationStatus().covered;
  const staff0 = E.staffOf(id).length;
  busy();
  const r = A.runAutomation();
  out.hired = E.staffOf(id).length - staff0;
  out.wages = r.wagesCents;
  out.actions = r.actions;
  // No lost customers: no extra hire.
  const L = E.ledgerFor(id);
  L.yesterday = { ...L.yesterday, lostSales: 0 };
  const staff1 = E.staffOf(id).length;
  A.runAutomation();
  out.noDemand = E.staffOf(id).length - staff1;
  // Fill every free workstation, then demand cannot add anyone.
  let n = 0;
  while (O.checkHire(id).ok && n < 20) { O.hireStaff(id); n++; }
  const staff2 = E.staffOf(id).length;
  busy();
  A.runAutomation();
  out.full = E.staffOf(id).length - staff2;
  out.free = E.getHiringStatus(id).filter(x => x.canHire).length;
  // A closed business is left alone.
  O.closeBusiness(id);
  out.closedCovered = A.getAutomationStatus().covered;
  O.openBusiness(id);
  return out;
});
console.log('  ', JSON.stringify(adv));
check(adv.coveredOne.join() === 'spaza_shop' && !adv.notCovered, 'without Multi-Branch only one business is automated');
check(adv.tier4 && adv.coveredAll.length === 2, 'Multi-Branch automates both businesses', adv.coveredAll.join(', '));
check(adv.hired === 1 && adv.wages > 0, 'lost customers and profit: one extra Kota hire', adv.actions.join(' | '));
check(adv.noDemand === 0, 'no lost customers: no extra hire');
check(adv.full === 0 && adv.free === 0, 'no hire past the workstations');
check(adv.closedCovered.join() === 'spaza_shop', 'a closed business is not automated');

// ─── Save and reload ────────────────────────────────────────
const state = async () => {
  const A = await import('/src/automation.js');
  const { G } = await import('/src/game.js');
  const s = A.getAutomationStatus();
  return { money: Math.round(G.money * 100), tier: s.tier, on: s.on, budget: s.budgetCents, reserve: s.reserveCents, branch: s.branch, last: s.last?.day };
};
await run(async () => (await import('/src/automation.js')).setAutomation({ budgetCents: 100000, reserveCents: 250000 }));
const before = await run(state);
const saved = await run(async () => (await import('/src/save.js')).saveNow('automation-check'));
check(saved === true, 'game saved');
await send('Page.reload');
await sleep(2500);
await startGame(false);
const after = await run(state);
check(JSON.stringify(before) === JSON.stringify(after), 'cash, automation tier, limits and last run unchanged after reload', JSON.stringify(after));

if (SHOT) {
  await run(async () => {
    const { G } = await import('/src/game.js');
    G.gameSpeed = 0;
    const { openGameSection } = await import('/src/ui/game-ui.js');
    openGameSection('employees');
    await new Promise(r => setTimeout(r, 700));
    document.querySelector('.mi-root .mi-automation')?.scrollIntoView({ block: 'start' });
    await new Promise(r => setTimeout(r, 300));
  });
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(SHOT, Buffer.from(shot.result.data, 'base64'));
  console.log(`  screenshot ${SHOT}`);
}

check(errors.length === 0, 'no console errors', errors.length ? [...new Set(errors)].join(' | ') : '');
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
await shutdown(failures ? 1 : 0);
