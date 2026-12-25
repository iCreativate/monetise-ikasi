// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — township trading measurement (dev tool, Node, no deps)
//  Plays a fresh township game in headless Chrome the way an attentive
//  player would (buy, equip, stock, hire one person, open, restock every
//  morning) and steps the real simulation at in-game speed 4. Prints each
//  business's daily books: customers, revenue, cost of sales, running
//  costs and net profit.
//    node tools/township-measure.mjs [--days 10] [--business spaza|kota|both|barber]
//  barber: the barber shop on its own (docs/BARBER_BUSINESS.md).
//    --level N    premises level, with every upgrade the level allows
//    --staff a,b  roles to hire, in order (default: one barber)
//    --verbose    room tiles, and where the barber's customers spend the day
//  Needs Google Chrome and python3 (for the static server). Set CHROME to
//  use another Chrome binary. Customer arrivals are random, so compare
//  averages over several days, not single days.
// ═══════════════════════════════════════════════════════════════

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const DAYS = Number(arg('days', 10));
const WHICH = arg('business', 'both');
const LEVEL = Number(arg('level', 1));
const VERBOSE = process.argv.includes('--verbose');
const STAFF = arg('staff', 'barber').split(',');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTTP_PORT = 8790 + Math.floor(Math.random() * 100);
const CDP_PORT = 9390 + Math.floor(Math.random() * 100);
// One step equals one frame at speed 4 (dt = 4 ticks); a day is 600 ticks.
const STEP_DT = 4;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'mi-measure-'));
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

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/` });
await sleep(2500);

// A fresh township game, past the title screen and the mission card.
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

const setup = await run(async (which, level, staff, verbose) => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const B = await import('/src/business.js');
  const F = await import('/src/food.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const out = { startCash: G.money, injected: 0 };
  // The measurement drives the simulation itself; the frame loop stays paused.
  G.gameSpeed = 0;
  const equipAll = (id) => {
    for (const e of getCatalogEntry(id).equipment) O.buyEquipment(id, e.id);
  };
  if (which !== 'kota' && which !== 'barber') {
    out.spazaBuy = O.buyBusiness('spaza_shop').ok;
    equipAll('spaza_shop');
    for (const p of B.getBusinessDef().products) B.orderProduct(p.id, p.reorderQty, { quiet: true });
    out.spazaHire = O.hireStaff('spaza_shop').ok;
    out.spazaOpen = O.openBusiness('spaza_shop').ok;
    out.cashAfterSpaza = Math.round(G.money);
  }
  if (which === 'barber') {
    G.money += 30000;
    out.injected += 30000;
    G.world.plots.plot_barber = 'available';
    const entry = getCatalogEntry('barber_shop');
    const unlock = entry.unlock;
    entry.unlock = {};
    out.barberBuy = O.buyBusiness('barber_shop');
    entry.unlock = unlock;
    equipAll('barber_shop');
    F.restockLowIngredients('barber_shop');
    const { simulationTick } = await import('/src/simulation.js');
    const { getRoomInstances } = await import('/src/map.js');
    const finishBuilders = () => {
      for (let n = 0; n < 30000 && getRoomInstances().some(r => r.premisesOf && r.constructionProgress < 1); n++) simulationTick(4);
    };
    const hire = role => { const r = O.hireStaff('barber_shop', role); return r.ok || r.reason; };
    out.barberHire = [hire(staff[0])];
    out.barberOpen = O.openBusiness('barber_shop');
    if (level >= 2) {
      const E = await import('/src/empire.js');
      finishBuilders();
      G.money += 60000;
      out.injected += 60000;
      E.buyUpgrade('barber_shop', 'second_chair');
      const M = await import('/src/milestones.js');
      out.levels = [];
      for (let l = 2; l <= level; l++) {
        M.recordMilestone('barber_shop', l, { quiet: true });
        const r = O.upgradePremises('barber_shop');
        out.levels.push(r.ok || r.reason);
        finishBuilders();
      }
      for (const u of ['reception_desk', 'hot_towel_cabinet', 'premium_clippers', 'colour_station']) E.buyUpgrade('barber_shop', u);
      F.restockLowIngredients('barber_shop');
    }
    out.barberHire.push(...staff.slice(1).map(hire));
    if (verbose) {
      const { getPremisesRoom } = await import('/src/world.js');
      const { getWalkable } = await import('/src/map.js');
      const room = getPremisesRoom('barber_shop');
      const w = getWalkable();
      const tag = list => (list || []).map(p => `${p.x},${p.y}${w[p.y]?.[p.x] ? '' : '!'}`).join(' ');
      out.room = { layout: room.layoutKey, at: [room.x, room.y, room.w, room.h], doors: tag(room.doors), hatch: tag(room.customerPositions), seats: tag(room.seatPositions), wait: tag(room.waitPositions) };
    }
  }
  if (which !== 'spaza' && which !== 'barber') {
    // The Kota's unlock and price are skipped: this run measures trading, not progression.
    const needed = 30000;
    G.money += needed;
    out.injected += needed;
    G.world.plots.plot_kota = 'available';
    const entry = getCatalogEntry('kota_takeaway');
    const unlock = entry.unlock;
    entry.unlock = {};
    out.kotaBuy = O.buyBusiness('kota_takeaway');
    entry.unlock = unlock;
    equipAll('kota_takeaway');
    F.restockLowIngredients('kota_takeaway');
    out.kotaHire = O.hireStaff('kota_takeaway').ok;
    out.kotaOpen = O.openBusiness('kota_takeaway');
  }
  return out;
}, WHICH, LEVEL, STAFF, VERBOSE);
console.log('setup', JSON.stringify(setup));

const days = [];
for (let d = 0; d < DAYS; d++) {
  const row = await run(async (stepDt) => {
    const { G } = await import('/src/game.js');
    const { simulationTick } = await import('/src/simulation.js');
    const B = await import('/src/business.js');
    const F = await import('/src/food.js');
    const { lowStockProducts } = await import('/src/inventory.js');
    G.gameSpeed = 0;
    // The page's frame loop keeps calling simulationTick(0) between runs, and
    // a customer can still pay then; that cash belongs to this day's books.
    const drift = window.__cashMark != null ? G.money - window.__cashMark : 0;
    // Morning restock, as an attentive player would.
    if (G.business) {
      const def = B.getBusinessDef();
      for (const p of lowStockProducts(def, G.business)) B.orderProduct(p.id, B.suggestedOrder(p.id), { quiet: true });
    }
    for (const id of F.foodBusinessIds()) F.restockLowIngredients(id);
    const startDay = G.day;
    const cashBefore = G.money - drift;
    const arrivedBefore = G.business?.customerStats?.arrived || 0;
    const paidBefore = G.business?.customerStats?.paid || 0;
    const states = {};
    for (let i = 0; i < 2000 && G.day === startDay && !G.gameOver; i++) {
      simulationTick(stepDt);
      for (const v of G.visitors) if (v.businessId === 'barber_shop' && v.state !== 'gone') states[v.state] = (states[v.state] || 0) + 1;
    }
    const book = (y) => y && {
      sales: y.sales || 0,
      revenue: (y.revenueCents || 0) / 100,
      cogs: (y.cogsCents || 0) / 100,
      expenses: (y.expensesCents || 0) / 100,
      net: (y.netCents || 0) / 100,
    };
    const food = {};
    for (const id of F.foodBusinessIds()) {
      const L = F.foodLedger(id);
      food[id] = { ...book(L.yesterday), served: L.customerStats?.served, lost: L.customerStats?.lost, arrived: L.customerStats?.arrived };
      if (id === 'barber_shop') food[id].states = states;
    }
    window.__cashMark = G.money;
    // Cash that moved without passing through any business's books (events,
    // leftover office systems).
    let booked = 0;
    const books = [book(G.business?.yesterday), ...Object.values(food)].filter(Boolean);
    for (const b of books) booked += (b.revenue || 0) - (b.expenses || 0);
    return {
      day: startDay,
      cash: Math.round(G.money),
      reputation: Math.round(G.reputation * 10) / 10,
      offBooks: Math.round((G.money - cashBefore - booked) * 100) / 100,
      projects: G.projects?.length || 0,
      gameOver: G.gameOver,
      spaza: G.business && {
        ...book(G.business.yesterday),
        arrived: (G.business.customerStats?.arrived || 0) - arrivedBefore,
        paid: (G.business.customerStats?.paid || 0) - paidBefore,
        lost: G.business.customerStats?.lost,
      },
      food,
    };
  }, STEP_DT);
  days.push(row);
  const s = row.spaza;
  const k = row.food.kota_takeaway;
  const b = row.food.barber_shop;
  console.log(`day ${row.day}  cash R${row.cash}  reputation ${row.reputation} (off the books R${row.offBooks})` +
    (s ? `  spaza: ${s.paid}/${s.arrived} paid, rev R${s.revenue}, cogs R${s.cogs}, costs R${s.expenses}, net R${s.net}` : '') +
    (k ? `  kota: ${k.sales} sales, rev R${k.revenue}, cogs R${k.cogs}, costs R${k.expenses}, net R${k.net}` : '') +
    (b ? `  barber: ${b.sales} sales, rev R${b.revenue}, supplies R${b.cogs}, costs R${b.expenses}, net R${b.net}` : '') +
    (b && VERBOSE ? `\n    arrived so far ${b.arrived}, lost so far ${JSON.stringify(b.lost)}, visitor-steps by state ${JSON.stringify(b.states)}` : ''));
  if (row.gameOver) break;
}

const avg = (pick) => {
  const v = days.map(pick).filter(x => typeof x === 'number');
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 100) / 100 : null;
};
console.log('\naverage per day');
if (days[0]?.spaza) {
  console.log(`  spaza: ${avg(r => r.spaza.paid)} customers paid of ${avg(r => r.spaza.arrived)} arrived, ` +
    `revenue R${avg(r => r.spaza.revenue)}, net R${avg(r => r.spaza.net)} (lost so far: ${JSON.stringify(days.at(-1).spaza.lost)})`);
}
if (days[0]?.food.kota_takeaway) {
  const k = days.at(-1).food.kota_takeaway;
  console.log(`  kota:  ${avg(r => r.food.kota_takeaway.sales)} sales, ` +
    `revenue R${avg(r => r.food.kota_takeaway.revenue)}, net R${avg(r => r.food.kota_takeaway.net)}` +
    ` (customers so far: ${JSON.stringify({ served: k.served, lost: k.lost })})`);
}
if (days[0]?.food.barber_shop) {
  const b = days.at(-1).food.barber_shop;
  console.log(`  barber: ${avg(r => r.food.barber_shop.sales)} sales, ` +
    `revenue R${avg(r => r.food.barber_shop.revenue)}, net R${avg(r => r.food.barber_shop.net)}` +
    ` (customers so far: ${JSON.stringify({ served: b.served, lost: b.lost })})`);
}
console.log(`  cash off the books: R${avg(r => r.offBooks)}`);
console.log(errors.length ? `\nconsole errors (${errors.length}):\n  ${[...new Set(errors)].join('\n  ')}` : '\nno console errors');
await shutdown(0);
