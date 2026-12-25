// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — workforce check (dev tool, Node, no deps)
//  Plays a fresh township game in headless Chrome and checks the
//  workforce in the live game (docs/WORKFORCE.md):
//    - several people in one role, and different roles side by side,
//      at the spaza and the Kota
//    - hiring stops when the workstations are full; equipment, upgrades
//      and premises levels make room for more
//    - every hire is paid: each day's wages equal the team's salaries
//    - more than one person serves / cooks while trading
//    - a dismissed employee stops working and stops being paid
//    - an employee moves to another business and role
//    - names, roles, employers and hire days survive a save and reload
//    - no console errors; the Employees panel is screenshotted
//    node tools/workforce-check.mjs [--shot out.png]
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
const profile = mkdtempSync(join(tmpdir(), 'mi-workforce-'));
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

// Everyone on the staff, as plain data.
const TEAM = async () => {
  const { G } = await import('/src/game.js');
  return G.agents.filter(a => a.roleKey !== 'ceo').map(a => ({
    id: a.id, name: a.name, roleKey: a.roleKey, businessId: a.businessId, characterId: a.characterId,
    salary: a.salary, hiredDay: a.hiredDay,
  }));
};

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/` });
await sleep(2500);
await startGame(true);

// ─── Spaza: several assistants, then mixed roles ────────────
console.log('spaza');
const spaza = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const B = await import('/src/business.js');
  const E = await import('/src/empire.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  G.gameSpeed = 0;
  G.money += 200000;
  const id = 'spaza_shop';
  const out = {};
  out.bought = O.buyBusiness(id).ok;
  out.beforeEquipment = O.checkHire(id, 'spaza_cashier').reason;
  for (const e of getCatalogEntry(id).equipment) O.buyEquipment(id, e.id);
  for (const p of B.getBusinessDef().products) B.orderProduct(p.id, p.reorderQty, { quiet: true });
  out.hire1 = O.hireStaff(id, 'shop_assistant').ok;
  out.hire2 = O.hireStaff(id, 'shop_assistant').ok;
  out.hire3 = O.hireStaff(id, 'shop_assistant').reason;
  out.cashierWhenFull = O.checkHire(id, 'spaza_cashier').reason;
  out.kioskPosts = E.getWorkstations(id).find(s => s.key === 'staff_post');
  out.opened = O.openBusiness(id).ok;
  // Grow to the walk-in shop: a third place behind the counter.
  // Weeks of trading stood in for by recording the milestones.
  const M = await import('/src/milestones.js');
  for (let l = 2; l <= 5; l++) M.recordMilestone(id, l, { quiet: true });
  out.level2 = O.upgradePremises(id).ok;
  out.level3 = O.upgradePremises(id).ok;
  out.racks = E.buyUpgrade(id, 'storeroom_racks').ok;
  out.stock = O.hireStaff(id, 'spaza_stock_assistant').ok;
  out.afterStock = O.checkHire(id, 'spaza_cashier').reason;
  out.level4 = O.upgradePremises(id).ok;
  out.level5 = O.upgradePremises(id).ok;
  out.cashier = O.hireStaff(id, 'spaza_cashier').ok;
  out.supervisorWhenFull = O.checkHire(id, 'spaza_supervisor').reason;
  out.posts = E.getWorkstations(id).find(s => s.key === 'staff_post');
  out.names = E.staffOf(id).map(a => a.name);
  out.roles = E.staffOf(id).map(a => a.roleKey);
  out.characters = [...new Set(E.staffOf(id).map(a => a.characterId))];
  return out;
});
console.log('  ', JSON.stringify(spaza));
check(spaza.bought && spaza.hire1 && spaza.hire2, 'two shop assistants hired');
check(spaza.beforeEquipment === 'needs_equipment', 'no cashier before the counter and till', spaza.beforeEquipment);
check(spaza.hire3 === 'no_workstation' && spaza.kioskPosts.used === 2 && spaza.kioskPosts.capacity === 2, 'a third assistant does not fit the kiosk', spaza.hire3);
check(spaza.cashierWhenFull === 'no_workstation', 'no cashier while the counter is full');
check(spaza.level3 && spaza.racks && spaza.stock, 'walk-in shop and storeroom racks: a stock assistant joins');
check(spaza.afterStock === 'no_workstation', 'three places behind the counter are full again');
check(spaza.level5 && spaza.cashier, 'supermarket: a cashier joins (fourth place)');
check(spaza.posts.used === 4 && spaza.posts.capacity === 4, 'four of four places used', `${spaza.posts.used}/${spaza.posts.capacity}`);
check(spaza.supervisorWhenFull === 'no_workstation', 'no supervisor once every place is taken');
check(new Set(spaza.names).size === spaza.names.length, 'every employee has their own name', spaza.names.join(', '));
check(spaza.characters.length === 1 && spaza.characters[0] === 'emp_shop_assistant', 'one existing character plays every spaza employee');

// ─── Kota: several cooks; equipment makes room ──────────────
console.log('kota');
const kota = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const F = await import('/src/food.js');
  const E = await import('/src/empire.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const id = 'kota_takeaway';
  G.world.plots.plot_kota = 'available';
  const entry = getCatalogEntry(id);
  const unlock = entry.unlock;
  entry.unlock = {};
  const out = { bought: O.buyBusiness(id).ok };
  entry.unlock = unlock;
  out.noFryer = O.checkHire(id, 'kota_cook').reason;
  for (const e of entry.equipment) O.buyEquipment(id, e.id);
  F.restockLowIngredients(id);
  out.cook1 = O.hireStaff(id, 'kota_cook').ok;
  out.cook2 = O.hireStaff(id, 'kota_cook').ok;
  out.cook3 = O.hireStaff(id, 'kota_cook').reason;
  out.fryer = E.buyUpgrade(id, 'second_fryer').ok;
  out.cook3b = O.hireStaff(id, 'kota_cook').ok;
  out.line = E.getWorkstations(id).find(s => s.key === 'cook_line');
  out.opened = O.openBusiness(id).ok;
  out.names = E.staffOf(id).map(a => a.name);
  return out;
});
console.log('  ', JSON.stringify(kota));
check(kota.noFryer === 'no_workstation', 'no cook before a fryer or griddle', kota.noFryer);
check(kota.cook1 && kota.cook2, 'two kota cooks hired (fryer and griddle)');
check(kota.cook3 === 'no_workstation', 'a third cook does not fit', kota.cook3);
check(kota.fryer && kota.cook3b, 'the second fryer makes room for a third cook');
check(kota.line.used === 3 && kota.line.capacity === 3, 'three of three cooking stations used');
check(new Set(kota.names).size === 3, 'three cooks with their own names', kota.names.join(', '));

// ─── Trading days ───────────────────────────────────────────
// The premises upgrades sent the builders in; trading starts on the day after they finish.
const built = await run(async (stepDt) => {
  const { G } = await import('/src/game.js');
  const { simulationTick } = await import('/src/simulation.js');
  const { getRoomInstances } = await import('/src/map.js');
  const building = () => getRoomInstances().some(r => r.premisesOf && r.constructionProgress < 1);
  let ticks = 0;
  for (; ticks < 20000 && building(); ticks++) simulationTick(stepDt);
  const day = G.day;
  for (let i = 0; i < 2000 && G.day === day; i++) simulationTick(stepDt);
  return { ticks, building: building() };
}, STEP_DT);
check(!built.building, 'builders finished the premises', `${built.ticks} steps`);
const rand = c => `R${(c / 100).toFixed(2)}`;
// Each trading day is seeded inside the page call that plays it, so the
// render loop between calls cannot shift the random stream. A quiet day can
// still be served by one person; two servers are expected over both days.
const allServers = new Set();
for (let d = 0; d < 2; d++) {
  const row = await run(async (stepDt, seedWith) => {
    (await import('/tools/scenario-lib.js')).seed(seedWith);
    const { G } = await import('/src/game.js');
    const { simulationTick } = await import('/src/simulation.js');
    const B = await import('/src/business.js');
    const F = await import('/src/food.js');
    const E = await import('/src/empire.js');
    const { lowStockProducts } = await import('/src/inventory.js');
    G.gameSpeed = 0;
    const def = B.getBusinessDef();
    for (const p of lowStockProducts(def, G.business)) B.orderProduct(p.id, B.suggestedOrder(p.id), { quiet: true });
    for (const id of F.foodBusinessIds()) F.restockLowIngredients(id);
    const salaries = {};
    for (const id of E.ownedBusinessIds()) salaries[id] = Math.round(E.staffOf(id).reduce((t, a) => t + a.salary, 0) * 100);
    const servers = new Set();
    let maxCooks = 0;
    let maxTakers = 0;
    const startDay = G.day;
    for (let i = 0; i < 2000 && G.day === startDay; i++) {
      simulationTick(stepDt);
      for (const a of G.agents) if (a._servingVisitor) servers.add(a.name);
      maxCooks = Math.max(maxCooks, F.cooksOnShift('kota_takeaway').length);
      maxTakers = Math.max(maxTakers, G.visitors.filter(v => v.businessId === 'kota_takeaway' && v.state === 'ordering').length);
    }
    const out = { day: startDay, servers: [...servers], maxCooks, maxTakers, biz: {} };
    for (const id of E.ownedBusinessIds()) {
      const y = E.ledgerFor(id).yesterday;
      out.biz[id] = { wages: y.costs.wagesCents, salaries: salaries[id], sales: y.sales, revenue: y.revenueCents };
    }
    (await import('/tools/scenario-lib.js')).restoreRandom();
    return out;
  }, STEP_DT, 2026 + d);
  for (const s of row.servers) allServers.add(s);
  console.log(`day ${row.day}: servers ${row.servers.join(', ')}; kota cooks on shift ${row.maxCooks}; orders taken at once ${row.maxTakers}`);
  for (const [id, b] of Object.entries(row.biz)) {
    console.log(`  ${id}: ${b.sales} sales, revenue ${rand(b.revenue)}, wages ${rand(b.wages)}`);
    check(b.wages === b.salaries, `${id}: wages = every employee's salary`, rand(b.salaries));
  }
  check(row.maxCooks === 3, 'three cooks on shift in the Kota kitchen', row.maxCooks);
  check(row.biz.spaza_shop.sales > 0 && row.biz.kota_takeaway.sales > 0, 'both businesses sold');
}
check(allServers.size >= 2, 'more than one employee served customers', [...allServers].join(', '));

// ─── Dismiss and move ───────────────────────────────────────
console.log('dismiss and move');
const moves = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const E = await import('/src/empire.js');
  const { todayCostLines } = await import('/src/finance.js');
  const out = {};
  const cashier = E.staffOf('spaza_shop').find(a => a.roleKey === 'spaza_cashier');
  const wagesBefore = todayCostLines('spaza_shop').wagesCents;
  out.dismissed = O.dismissStaff(cashier.id).ok;
  out.gone = !G.agents.includes(cashier);
  out.wageDrop = wagesBefore - todayCostLines('spaza_shop').wagesCents;
  out.again = O.dismissStaff(cashier.id).reason;
  // A Kota cook moves to the spaza counter, where a place is now free.
  const cook = E.staffOf('kota_takeaway')[2];
  out.cookName = cook.name;
  out.check = O.checkReassign(cook.id, 'spaza_shop', 'shop_assistant').ok;
  const r = O.reassignStaff(cook.id, 'spaza_shop', 'shop_assistant');
  out.moved = r.ok;
  out.after = { name: cook.name, businessId: cook.businessId, roleKey: cook.roleKey, characterId: cook.characterId, salary: cook.salary };
  out.kotaCooks = E.staffOf('kota_takeaway').length;
  out.fullAgain = O.checkReassign(E.staffOf('kota_takeaway')[0].id, 'spaza_shop', 'shop_assistant').reason;
  out.kotaSlot = O.checkHire('kota_takeaway', 'kota_cook').ok;
  return out;
});
console.log('  ', JSON.stringify(moves));
check(moves.dismissed && moves.gone, 'the cashier is dismissed and leaves the map');
check(moves.wageDrop === 11000, 'payroll drops by the cashier\'s wage', rand(moves.wageDrop));
check(moves.again === 'not_found', 'they cannot be dismissed twice');
check(moves.moved && moves.after.businessId === 'spaza_shop' && moves.after.roleKey === 'shop_assistant', 'a Kota cook moves to the spaza counter');
check(moves.after.name === moves.cookName && moves.after.characterId === 'emp_shop_assistant' && moves.after.salary === 100, 'they keep their name, take the role\'s art and wage');
check(moves.kotaCooks === 2 && moves.kotaSlot, 'the Kota has a free cooking station again');
check(moves.fullAgain === 'no_workstation', 'the spaza counter is full again');

// A day after: the dismissed cashier is not paid; the moved cook is paid at the spaza.
const nextDay = await run(async (stepDt) => {
  const { G } = await import('/src/game.js');
  const { simulationTick } = await import('/src/simulation.js');
  const E = await import('/src/empire.js');
  const salaries = {};
  for (const id of E.ownedBusinessIds()) salaries[id] = Math.round(E.staffOf(id).reduce((t, a) => t + a.salary, 0) * 100);
  const startDay = G.day;
  for (let i = 0; i < 2000 && G.day === startDay; i++) simulationTick(stepDt);
  const out = {};
  for (const id of E.ownedBusinessIds()) out[id] = { wages: E.ledgerFor(id).yesterday.costs.wagesCents, salaries: salaries[id] };
  return out;
}, STEP_DT);
for (const [id, b] of Object.entries(nextDay)) check(b.wages === b.salaries, `${id}: wages after the changes = the team now`, rand(b.wages));

// ─── Save and reload ────────────────────────────────────────
const before = await run(TEAM);
const saved = await run(async () => (await import('/src/save.js')).saveNow('workforce-check'));
check(saved === true, 'game saved');
await send('Page.reload');
await sleep(2500);
await startGame(false);
const after = await run(TEAM);
const key = (t) => t.map(a => `${a.name}|${a.roleKey}|${a.businessId}|${a.characterId}|${a.salary}|${a.hiredDay}`).sort().join('\n');
check(key(before) === key(after), 'names, roles, employers, wages and hire days unchanged after reload', `${after.length} staff`);
const hiring = await run(async () => {
  const E = await import('/src/empire.js');
  return Object.fromEntries(E.ownedBusinessIds().map(id => [id, E.getWorkstations(id).map(s => `${s.key}:${s.used}/${s.capacity}`)]));
});
console.log('  workstations', JSON.stringify(hiring));
check(hiring.spaza_shop.includes('staff_post:4/4') && hiring.kota_takeaway.includes('cook_line:2/3'), 'workstation use restored');

if (SHOT) {
  await run(async () => {
    const { G } = await import('/src/game.js');
    G.gameSpeed = 0;
    const { openGameSection } = await import('/src/ui/game-ui.js');
    openGameSection('employees');
    await new Promise(r => setTimeout(r, 700));
  });
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(SHOT, Buffer.from(shot.result.data, 'base64'));
  await run(async () => {
    document.querySelector('.mi-root .mi-workforce')?.scrollIntoView({ block: 'start' });
    await new Promise(r => setTimeout(r, 300));
  });
  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  const file2 = SHOT.replace(/\.png$/, '-hiring.png');
  writeFileSync(file2, Buffer.from(shot2.result.data, 'base64'));
  console.log(`  screenshots ${SHOT}, ${file2}`);
}

check(errors.length === 0, 'no console errors', errors.length ? [...new Set(errors)].join(' | ') : '');
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
await shutdown(failures ? 1 : 0);
