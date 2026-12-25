// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — barber check (dev tool, Node, no deps)
//  Plays a fresh township game in headless Chrome and checks the barber
//  shop in the live game (docs/BARBER_BUSINESS.md):
//    - buying places the procedural premises on the barber plot
//    - customers book in, sit in a chair, are served, pay and leave
//    - services use supplies; the day close books wages, rent and utilities
//    - one barber per chair; the second chair and premises level 2 add more
//    - a receptionist takes the money; level 2 adds the hot towel shave
//    - the Services panel renders; everything survives a save and reload
//    node tools/barber-check.mjs [--shot out.png]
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
const profile = mkdtempSync(join(tmpdir(), 'mi-barber-'));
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

// ─── Buy and set up ─────────────────────────────────────────
console.log('setup');
const setup = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const F = await import('/src/food.js');
  const E = await import('/src/empire.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const { getPremisesRoom } = await import('/src/world.js');
  G.gameSpeed = 0;
  G.money += 500000;
  const id = 'barber_shop';
  G.world.plots.plot_barber = 'available';
  const entry = getCatalogEntry(id);
  const unlock = entry.unlock;
  entry.unlock = {};
  const before = Math.round(G.money * 100);
  const bought = O.buyBusiness(id);
  entry.unlock = unlock;
  const out = { bought: bought.ok, paid: before - Math.round(G.money * 100), price: Math.round((bought.price || 0) * 100) };
  const room = getPremisesRoom(id);
  out.room = room && { type: room.typeKey, layout: room.layoutKey, seats: room.seatPositions.length, x: room.x, y: room.y, w: room.w, h: room.h };
  out.hireEarly = O.hireStaff(id, 'barber').reason;
  for (const e of entry.equipment) O.buyEquipment(id, e.id);
  out.restock = F.restockLowIngredients(id).ok;
  out.hire = O.hireStaff(id, 'barber').ok;
  out.second = O.hireStaff(id, 'barber').reason;
  out.open = O.openBusiness(id).ok;
  out.menu = F.menuAvailability(id).filter(m => m.onMenu).map(m => m.item.id);
  out.status = E.getBusinessStatus(id);
  return out;
});
console.log('  ', JSON.stringify(setup));
check(setup.bought && setup.paid === setup.price && setup.price > 0, 'bought for exactly the plot price', `R${setup.paid / 100}`);
check(setup.room?.type === 'barber_room' && setup.room.layout === 'barber_1' && setup.room.seats === 2, 'procedural premises placed on the barber plot', JSON.stringify(setup.room));
check(setup.hireEarly === 'needs_equipment' || setup.hireEarly === 'no_workstation', 'no barber without a chair and clippers', setup.hireEarly);
check(setup.restock && setup.hire && setup.open && setup.status === 'operational', 'supplies bought, barber hired, shop open');
check(setup.second === 'no_workstation', 'one chair: a second barber does not fit', setup.second);
check(['haircut', 'fade', 'beard_trim', 'kids_cut', 'line_up'].every(s => setup.menu.includes(s)) && !setup.menu.includes('hot_towel_shave'), 'opening services offered', setup.menu.join(', '));

check(await finishBuilders(), 'builders finished');

// Runs whole days, topping up supplies and cash; watches customers in the chairs.
const trade = (days) => run(async (stepDt, n) => {
  const { G } = await import('/src/game.js');
  const { simulationTick } = await import('/src/simulation.js');
  const F = await import('/src/food.js');
  const { getPremisesRoom } = await import('/src/world.js');
  const id = 'barber_shop';
  const L = F.foodLedger(id);
  const room = getPremisesRoom(id);
  const seat = (v) => room.seatPositions.some(p => p.x === Math.round(v.x) && p.y === Math.round(v.y));
  const out = { maxSeated: 0, unseatedWork: 0, unseatedStart: 0, receptionTook: 0, sold0: L.lifetime.sales, rev0: L.lifetime.revenueCents, blades0: L.ingredients.blade.usedTotal };
  const prev = new Map();
  const prevState = new Map();
  for (let d = 0; d < n; d++) {
    F.restockLowIngredients(id);
    G.money += 3000;
    const day = G.day;
    for (let i = 0; i < 3000 && G.day === day; i++) {
      simulationTick(stepDt);
      const mine = G.visitors.filter(v => v.businessId === id && v.state !== 'gone');
      out.maxSeated = Math.max(out.maxSeated, mine.filter(v => v.spotKind === 'seat' && seat(v)).length);
      for (const o of G.orders) {
        if (o.businessId && o.businessId !== id) continue;
        const was = prev.get(o);
        if (o.state === 'cooking' && was != null && o.prepLeft < was && !o.seated) out.unseatedWork++;
        if (o.state === 'cooking' && prevState.get(o) === 'queued' && !o.seated) out.unseatedStart++;
        prev.set(o, o.prepLeft);
        prevState.set(o, o.state);
      }
      for (const v of mine) if (v.state === 'ordering' && v.taker?.roleKey === 'barber_receptionist') v._countedTaker || (v._countedTaker = true, out.receptionTook++);
    }
  }
  out.sold = L.lifetime.sales - out.sold0;
  out.revenue = L.lifetime.revenueCents - out.rev0;
  out.blades = L.ingredients.blade.usedTotal - out.blades0;
  out.last = L.yesterday || null;
  out.stats = L.customerStats;
  out.byService = Object.fromEntries(Object.entries(L.menu).filter(([, m]) => m.soldTotal > 0).map(([k, m]) => [k, m.soldTotal]));
  return out;
}, STEP_DT, days);

console.log('trading, level 1');
const t1 = await trade(2);
console.log('  ', JSON.stringify(t1));
check(t1.sold > 0 && t1.revenue > 0, 'customers were served and paid', `${t1.sold} served, R${t1.revenue / 100}`);
check(t1.maxSeated >= 1, 'customers sat in a chair to be served', `up to ${t1.maxSeated} seated`);
check(t1.unseatedWork === 0, 'no service was worked on before the customer sat down', `${t1.unseatedWork} ticks`);
check(t1.unseatedStart === 0, 'a barber starts only on a customer already in a chair', `${t1.unseatedStart} started early`);
check(t1.blades > 0, 'services used supplies', `${t1.blades} blades`);
const c = t1.last?.costs || {};
check(t1.last && c.wagesCents === 14000 && c.rentCents === 2500 && c.utilitiesCents === 2000, 'day close booked wages R140, rent R25, utilities R20', JSON.stringify(c));
check(t1.last && t1.last.netCents === t1.last.revenueCents - t1.last.cogsCents - Object.values(c).reduce((a, b) => a + b, 0), 'net = takings - supplies - running costs');

// ─── Growth ─────────────────────────────────────────────────
console.log('growth');
const grow = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const F = await import('/src/food.js');
  const E = await import('/src/empire.js');
  const id = 'barber_shop';
  const out = {};
  out.chair = E.buyUpgrade(id, 'second_chair').ok;
  out.hire2 = O.hireStaff(id, 'barber').ok;
  out.hire3 = O.hireStaff(id, 'barber').reason;
  out.deskEarly = E.checkUpgrade(id, 'reception_desk').reason;
  const M = await import('/src/milestones.js');
  M.recordMilestone(id, 2, { quiet: true });
  const before = Math.round(G.money * 100);
  const r = O.upgradePremises(id);
  out.level = { ok: r.ok, cost: Math.round((r.premises?.cost || 0) * 100), paid: before - Math.round(G.money * 100) };
  out.desk = E.buyUpgrade(id, 'reception_desk').ok;
  out.towels = E.buyUpgrade(id, 'hot_towel_cabinet').ok;
  out.hire3b = O.hireStaff(id, 'barber').ok;
  out.reception = O.hireStaff(id, 'barber_receptionist').ok;
  F.restockLowIngredients(id);
  out.menu = F.menuAvailability(id).filter(m => m.onMenu).map(m => m.item.id);
  out.chairs = E.getWorkstations(id).find(s => s.key === 'chair').capacity;
  out.staff = E.staffOf(id).map(a => a.roleKey);
  return out;
});
console.log('  ', JSON.stringify(grow));
check(grow.chair && grow.hire2 && grow.hire3 === 'no_workstation', 'second chair: a second barber, and no third');
check(grow.deskEarly === 'premises_level', 'the reception desk needs premises level 2');
check(grow.level.ok && grow.level.paid === grow.level.cost && grow.level.cost > 0, 'premises level 2 charges exactly its cost', `R${grow.level.paid / 100}`);
check(grow.desk && grow.towels && grow.hire3b && grow.reception && grow.chairs === 4, 'level 2: four chairs, a reception desk and a receptionist', grow.staff.join(', '));
check(grow.menu.includes('hot_towel_shave'), 'the hot towel shave is offered');
check(await finishBuilders(), 'builders finished');
const room2 = await run(async () => {
  const { getPremisesRoom } = await import('/src/world.js');
  const r = getPremisesRoom('barber_shop');
  return { layout: r.layoutKey, seats: r.seatPositions.length, reception: !!r.stations?.reception };
});
check(room2.layout === 'barber_2' && room2.seats === 4 && room2.reception, 'the premises were rebuilt with four chairs and a reception', JSON.stringify(room2));

console.log('trading, level 2');
const t2 = await trade(2);
console.log('  ', JSON.stringify(t2));
check(t2.sold > 0, 'customers served at level 2', `${t2.sold} served`);
check(t2.receptionTook > 0, 'the receptionist booked customers in', `${t2.receptionTook} bookings`);
check(t2.unseatedWork === 0, 'still no service before the customer sat down');
check(t2.unseatedStart === 0, 'with several barbers, still none starts on a customer without a chair', `${t2.unseatedStart} started early`);
check(t2.maxSeated >= 2, 'several chairs in use at once', `up to ${t2.maxSeated} seated`);

// ─── Services panel ─────────────────────────────────────────
const panel = await run(async () => {
  const { G } = await import('/src/game.js');
  G.gameSpeed = 0;
  const { openGameSection } = await import('/src/ui/game-ui.js');
  const { openPanel } = await import('/src/ui/sheet.js');
  openGameSection('businesses');
  openPanel('kitchen', 'barber_shop', { push: true });
  await new Promise(r => setTimeout(r, 800));
  const text = document.body.innerText || '';
  return { services: text.includes('Hot towel shave'), barbers: text.includes('Barbers at work'), supplies: text.includes('Razor blade'), kitchen: text.includes('Cooks in the kitchen') };
});
check(panel.services && panel.barbers && panel.supplies && !panel.kitchen, 'Services panel shows services, barbers and supplies', JSON.stringify(panel));
if (SHOT) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(SHOT.replace(/\.png$/, '-panel.png'), Buffer.from(shot.result.data, 'base64'));
  await run(async () => {
    const { closeSheet } = await import('/src/ui/sheet.js').catch(() => ({}));
    if (closeSheet) closeSheet();
    document.querySelectorAll('.mi-sheet-close, [data-close]').forEach(b => b.click());
    const { G } = await import('/src/game.js');
    const { centerOn } = await import('/src/engine.js');
    const { simulationTick } = await import('/src/simulation.js');
    for (let i = 0; i < 400; i++) simulationTick(1);
    centerOn(38, 8, 2);
    G.gameSpeed = 0;
    await new Promise(r => setTimeout(r, 600));
  });
  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(SHOT, Buffer.from(shot2.result.data, 'base64'));
  console.log(`  screenshots ${SHOT}`);
}

// ─── Save and reload ────────────────────────────────────────
const state = async () => {
  const { G } = await import('/src/game.js');
  const E = await import('/src/empire.js');
  const F = await import('/src/food.js');
  const { getPremisesRoom } = await import('/src/world.js');
  const L = F.foodLedger('barber_shop');
  return {
    money: Math.round(G.money * 100),
    level: E.premisesLevelOf('barber_shop'),
    upgrades: E.ownedUpgrades('barber_shop'),
    staff: E.staffOf('barber_shop').map(a => a.roleKey).sort(),
    blades: L.ingredients.blade.store,
    sales: L.lifetime.sales,
    layout: getPremisesRoom('barber_shop')?.layoutKey,
  };
};
const before = await run(state);
check(await run(async () => (await import('/src/save.js')).saveNow('barber-check')) === true, 'game saved');
await send('Page.reload');
await sleep(2500);
await startGame(false);
const savedMoney = await run(async () => {
  const { decodeSave } = await import('/src/save-format.js');
  const { SAVE_CONFIG } = await import('/src/save-config.js');
  const d = decodeSave(localStorage.getItem(SAVE_CONFIG.storageKey));
  return d.ok ? Math.round(d.save.data.money * 100) : null;
});
await run(async () => { (await import('/src/game.js')).G.gameSpeed = 0; });
const after = await run(state);
const strip = ({ money, sales, blades, ...rest }) => rest;
check(savedMoney === before.money, 'cash in the save matches', `R${(savedMoney / 100).toFixed(2)}`);
check(JSON.stringify(strip(before)) === JSON.stringify(strip(after)), 'level, upgrades, staff and premises unchanged after reload', JSON.stringify(strip(after)));
check(after.sales >= before.sales && after.blades <= before.blades, 'books carried over (time away may add trading)', `${before.sales} → ${after.sales} sales`);

check(errors.length === 0, 'no console errors', errors.length ? [...new Set(errors)].join(' | ') : '');
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
await shutdown(failures ? 1 : 0);
