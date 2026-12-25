// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — growth check (dev tool, Node, no deps)
//  Plays a fresh township game in headless Chrome and checks business
//  growth in the live game (docs/GROWTH.md):
//    - premises upgrades charge exactly their cost
//    - new products (spaza) and dishes (Kota) go on sale and are bought
//    - workstation places grow; more staff can be hired
//    - the spaza and the Kota keep separate books
//    - levels and new stock survive a save and reload
//    - the Growth panel renders; no console errors
//    node tools/growth-check.mjs [--shot out.png]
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
const profile = mkdtempSync(join(tmpdir(), 'mi-growth-'));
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

const finishBuilders = async () => run(async (stepDt) => {
  const { simulationTick } = await import('/src/simulation.js');
  const { getRoomInstances } = await import('/src/map.js');
  const building = () => getRoomInstances().some(r => r.premisesOf && r.constructionProgress < 1);
  let n = 0;
  for (; n < 30000 && building(); n++) simulationTick(stepDt);
  return !building();
}, STEP_DT);

// ─── Spaza: levels 1 → 3 ────────────────────────────────────
console.log('spaza');
const spaza = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const B = await import('/src/business.js');
  const E = await import('/src/empire.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  G.gameSpeed = 0;
  G.money += 500000;
  const id = 'spaza_shop';
  O.buyBusiness(id);
  for (const e of getCatalogEntry(id).equipment) O.buyEquipment(id, e.id);
  for (const p of B.getBusinessDef().products) B.orderProduct(p.id, p.reorderQty, { quiet: true });
  O.hireStaff(id, 'shop_assistant');
  O.openBusiness(id);
  const out = { level1: B.getBusinessDef().products.map(p => p.id) };
  out.orderLocked = B.orderLimits('maize_meal').maxQty;
  out.posts1 = E.getWorkstations(id).find(s => s.key === 'staff_post').capacity;
  const M = await import('/src/milestones.js');
  for (const l of [2, 3]) M.recordMilestone(id, l, { quiet: true });
  const charges = [];
  for (const level of [2, 3]) {
    const before = Math.round(G.money * 100);
    const r = O.upgradePremises(id);
    charges.push({ level, ok: r.ok, cost: Math.round((r.premises?.cost || 0) * 100), paid: before - Math.round(G.money * 100) });
  }
  out.charges = charges;
  out.level3 = B.getBusinessDef().products.map(p => p.id);
  out.posts3 = E.getWorkstations(id).find(s => s.key === 'staff_post').capacity;
  out.maxInside = B.getBusinessDef().customers.maxInside;
  out.layout = B.getBusinessDef().premises.layout;
  for (const pid of ['maize_meal', 'canned_fish', 'toiletries', 'nappies']) {
    const p = B.getBusinessDef().products.find(x => x.id === pid);
    out[pid] = B.orderProduct(pid, p.reorderQty, { quiet: true }).ok;
  }
  out.hire2 = O.hireStaff(id, 'shop_assistant').ok;
  out.hire3 = O.hireStaff(id, 'spaza_supervisor').ok;
  return out;
});
console.log('  ', JSON.stringify(spaza));
check(!spaza.level1.includes('maize_meal') && spaza.orderLocked === 0, 'level 1: maize meal is not stocked or orderable');
check(spaza.charges.every(c => c.ok && c.paid === c.cost && c.cost > 0), 'each premises upgrade charges exactly its cost', spaza.charges.map(c => `L${c.level} R${c.paid / 100}`).join(', '));
check(['maize_meal', 'canned_fish', 'toiletries', 'nappies'].every(p => spaza.level3.includes(p) && spaza[p]), 'level 3: four new product lines on sale and ordered');
check(spaza.posts1 === 2 && spaza.posts3 === 3 && spaza.hire2 && spaza.hire3, 'counter places 2 → 3: a second assistant and a supervisor hired');
check(spaza.layout === 'shop' && spaza.maxInside > 0, 'the premises became a walk-in shop', spaza.layout);

// ─── Kota: stage 1 → 3 ──────────────────────────────────────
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
  O.buyBusiness(id);
  entry.unlock = unlock;
  for (const e of entry.equipment) O.buyEquipment(id, e.id);
  F.restockLowIngredients(id);
  O.hireStaff(id, 'kota_cook');
  O.openBusiness(id);
  const out = { menu1: F.foodDef(id).menu.map(m => m.id) };
  out.cook1 = E.getWorkstations(id).find(s => s.key === 'cook_line').capacity;
  const M = await import('/src/milestones.js');
  for (const l of [2, 3]) M.recordMilestone(id, l, { quiet: true });
  const charges = [];
  for (const level of [2, 3]) {
    const before = Math.round(G.money * 100);
    const r = O.upgradePremises(id);
    charges.push({ level, ok: r.ok, cost: Math.round((r.premises?.cost || 0) * 100), paid: before - Math.round(G.money * 100) });
  }
  out.charges = charges;
  out.menu3 = F.foodDef(id).menu.map(m => m.id);
  out.ings3 = F.foodDef(id).ingredients.map(g => g.id);
  F.restockLowIngredients(id);
  out.wingsStock = F.foodLedger(id).ingredients.chicken_wing.store;
  out.cook3 = E.getWorkstations(id).find(s => s.key === 'cook_line').capacity;
  // The till and dining tables are stage-2 and stage-3 fittings: they make room for a cashier and a server.
  out.till = E.buyUpgrade(id, 'till_point').ok;
  out.tables = E.buyUpgrade(id, 'dining_area').ok;
  let hires = 0;
  for (const role of ['kota_cook', 'kota_cashier', 'kota_server']) if (O.hireStaff(id, role).ok) hires++;
  out.hires = hires;
  out.onMenu = F.menuAvailability(id).filter(m => m.onMenu).map(m => m.item.id);
  return out;
});
console.log('  ', JSON.stringify(kota));
check(!kota.menu1.includes('wings_chips') && !kota.menu1.includes('double_russian'), 'stage 1 menu has no restaurant dishes');
check(kota.charges.every(c => c.ok && c.paid === c.cost && c.cost > 0), 'each Kota stage charges exactly its cost', kota.charges.map(c => `L${c.level} R${c.paid / 100}`).join(', '));
check(kota.menu3.includes('double_russian') && kota.menu3.includes('wings_chips') && kota.ings3.includes('chicken_wing'), 'stage 3 adds dishes and the wings ingredient');
check(kota.wingsStock > 0 && kota.onMenu.includes('wings_chips'), 'wings stocked and on the menu', `${kota.wingsStock} wings`);
check(kota.cook3 > kota.cook1 && kota.till && kota.tables && kota.hires === 3, 'a larger kitchen: more cooking places and more hires', `cook line ${kota.cook1} → ${kota.cook3}, ${kota.hires} hired`);

// ─── Trading: new items sell; books stay separate ───────────
check(await finishBuilders(), 'builders finished');
const trade = await run(async (stepDt) => {
  const { G } = await import('/src/game.js');
  const { simulationTick } = await import('/src/simulation.js');
  const B = await import('/src/business.js');
  const F = await import('/src/food.js');
  const E = await import('/src/empire.js');
  const { lowStockProducts } = await import('/src/inventory.js');
  const newItems = ['maize_meal', 'canned_fish', 'toiletries', 'nappies'];
  const sold0 = Object.fromEntries(newItems.map(p => [p, G.business.products[p].soldTotal]));
  const dishes = ['double_russian', 'wings_chips'];
  const dish0 = Object.fromEntries(dishes.map(m => [m, F.foodLedger('kota_takeaway').menu[m].soldTotal]));
  // New lines sell a few units a day, so three days can show none by chance.
  for (let d = 0; d < 5; d++) {
    const def = B.getBusinessDef();
    for (const p of lowStockProducts(def, G.business)) B.orderProduct(p.id, B.suggestedOrder(p.id), { quiet: true });
    F.restockLowIngredients('kota_takeaway');
    G.money += 5000;
    const day = G.day;
    for (let i = 0; i < 3000 && G.day === day; i++) simulationTick(stepDt);
  }
  const out = {
    sold: Object.fromEntries(newItems.map(p => [p, G.business.products[p].soldTotal - sold0[p]])),
    dishes: Object.fromEntries(dishes.map(m => [m, F.foodLedger('kota_takeaway').menu[m].soldTotal - dish0[m]])),
  };
  const books = {};
  for (const id of E.ownedBusinessIds()) {
    const L = E.ledgerFor(id);
    const rec = E.getBusinessRecord(id);
    books[id] = { revenue: L.lifetime.revenueCents, history: L.history.length, staff: E.staffOf(id).map(a => a.businessId),
      status: rec.status, arrears: rec.arrears };
  }
  out.books = books;
  out.stock = Object.fromEntries(newItems.map(p => { const s = G.business.products[p]; return [p, `${s.shelf}/${s.store}`]; }));
  out.separate = E.ledgerFor('spaza_shop') !== E.ledgerFor('kota_takeaway');
  return out;
}, STEP_DT);
console.log('  ', JSON.stringify(trade));
const newSold = Object.values(trade.sold).reduce((a, b) => a + b, 0);
check(newSold > 0, 'customers bought the new spaza products', JSON.stringify(trade.sold));
check(Object.values(trade.dishes).reduce((a, b) => a + b, 0) > 0, 'customers ordered the new Kota dishes', JSON.stringify(trade.dishes));
check(trade.separate && trade.books.spaza_shop.staff.every(b => b === 'spaza_shop') && trade.books.kota_takeaway.staff.every(b => b === 'kota_takeaway')
  && trade.books.spaza_shop.revenue > 0 && trade.books.kota_takeaway.revenue > 0, 'each business has its own books and staff');

// ─── Growth panel and save/reload ───────────────────────────
const panel = await run(async () => {
  const { G } = await import('/src/game.js');
  const E = await import('/src/empire.js');
  G.gameSpeed = 0;
  const { openGameSection } = await import('/src/ui/game-ui.js');
  const { openPanel } = await import('/src/ui/sheet.js');
  openGameSection('businesses');
  openPanel('growth', 'spaza_shop', { push: true });
  await new Promise(r => setTimeout(r, 800));
  const text = document.body.innerText || '';
  const g = E.getGrowth('spaza_shop');
  return {
    hasLevels: text.includes('Level 4 of 5'), hasNext: g.levels.find(l => l.state === 'next')?.estimate?.enough,
    payback: g.levels.find(l => l.state === 'next')?.estimate?.paybackDays ?? null,
  };
});
check(panel.hasLevels, 'Growth panel lists the premises levels');
check(panel.hasNext === true, 'next-level estimate from recent trading', `payback ${panel.payback ?? 'not covered'} days`);
if (SHOT) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(SHOT, Buffer.from(shot.result.data, 'base64'));
  await run(async () => {
    document.querySelectorAll('.mi-root .mi-section')[1]?.scrollIntoView({ block: 'start' });
    await new Promise(r => setTimeout(r, 300));
  });
  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(SHOT.replace(/\.png$/, '-levels.png'), Buffer.from(shot2.result.data, 'base64'));
  console.log(`  screenshots ${SHOT}`);
}

const state = async () => {
  const { G } = await import('/src/game.js');
  const E = await import('/src/empire.js');
  const F = await import('/src/food.js');
  return {
    money: Math.round(G.money * 100),
    levels: E.ownedBusinessIds().map(id => `${id}:${E.premisesLevelOf(id)}`),
    maize: G.business.products.maize_meal.shelf + G.business.products.maize_meal.store,
    maizeSold: G.business.products.maize_meal.soldTotal,
    wings: F.foodLedger('kota_takeaway').ingredients.chicken_wing.store,
    wingsUsed: F.foodLedger('kota_takeaway').ingredients.chicken_wing.usedTotal,
    staff: E.ownedBusinessIds().map(id => E.staffOf(id).length),
  };
};
const before = await run(state);
check(await run(async () => (await import('/src/save.js')).saveNow('growth-check')) === true, 'game saved');
await send('Page.reload');
await sleep(2500);
await startGame(false);
// A restored run starts at normal speed and may sell before it is paused,
// so cash and stock are compared with the save itself.
const saved = await run(async () => {
  const { decodeSave } = await import('/src/save-format.js');
  const { SAVE_CONFIG } = await import('/src/save-config.js');
  const d = decodeSave(localStorage.getItem(SAVE_CONFIG.storageKey));
  if (!d.ok) return null;
  const p = d.save.data.business.products.maize_meal;
  const w = d.save.data.ledgers.kota_takeaway.ingredients.chicken_wing;
  return { money: Math.round(d.save.data.money * 100), maize: p.shelf + p.store, maizeSold: p.soldTotal, wings: w.store, wingsUsed: w.usedTotal };
});
await run(async () => { (await import('/src/game.js')).G.gameSpeed = 0; });
const after = await run(state);
check(saved?.money === before.money, 'cash in the save matches', `R${((saved?.money || 0) / 100).toFixed(2)}`);
check(saved && saved.maize === before.maize && saved.maizeSold === before.maizeSold && saved.wings === before.wings && saved.wingsUsed === before.wingsUsed,
  'stock in the save matches', JSON.stringify(saved));
check(JSON.stringify([after.levels, after.staff]) === JSON.stringify([before.levels, before.staff]), 'levels and staff unchanged after reload', JSON.stringify([after.levels, after.staff]));
check(saved && after.maize + (after.maizeSold - saved.maizeSold) === saved.maize && after.wings + (after.wingsUsed - saved.wingsUsed) === saved.wings,
  'stock restored from the save (less what sold since)', `maize ${saved?.maize} → ${after.maize} (${after.maizeSold - (saved?.maizeSold || 0)} sold), wings ${saved?.wings} → ${after.wings} (${after.wingsUsed - (saved?.wingsUsed || 0)} used)`);

check(errors.length === 0, 'no console errors', errors.length ? [...new Set(errors)].join(' | ') : '');
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
await shutdown(failures ? 1 : 0);
