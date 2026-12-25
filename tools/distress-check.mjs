// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — running out of cash check (dev tool, Node, no deps)
//  Plays a fresh township game in headless Chrome and checks, through the
//  real day close (docs/FINANCE.md, "Running out of cash"):
//    - with no cash, rent and bills become arrears; cash never goes below
//      zero for running costs and the books show only what was paid
//    - warnings each day, then the landlord closes the business
//    - it cannot reopen until paid; paying clears it and it reopens
//    - the township loan: offer, cash in, instalments, a missed instalment
//    - arrears and the loan survive a save and reload
//    - bankruptcy comes only after the countdown with nothing trading
//    node tools/distress-check.mjs [--shot out.png]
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
const profile = mkdtempSync(join(tmpdir(), 'mi-distress-'));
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

// A barber shop bought, equipped, staffed and open, past the rent-free days.
console.log('setup');
const setup = await run(async () => {
  const { G } = await import('/src/game.js');
  const O = await import('/src/ownership.js');
  const F = await import('/src/food.js');
  const { getCatalogEntry } = await import('/src/business-registry.js');
  const { simulationTick } = await import('/src/simulation.js');
  const { getRoomInstances } = await import('/src/map.js');
  G.gameSpeed = 0;
  G.day = 30;
  G.money += 60000;
  G.world.plots.plot_barber = 'available';
  const entry = getCatalogEntry('barber_shop');
  const unlock = entry.unlock;
  entry.unlock = {};
  const bought = O.buyBusiness('barber_shop').ok;
  entry.unlock = unlock;
  for (const e of entry.equipment) O.buyEquipment('barber_shop', e.id);
  F.restockLowIngredients('barber_shop');
  O.hireStaff('barber_shop', 'barber');
  for (let n = 0; n < 30000 && getRoomInstances().some(r => r.premisesOf && r.constructionProgress < 1); n++) simulationTick(4);
  const open = O.openBusiness('barber_shop').ok;
  window.__toasts = [];
  const T = await import('/src/ui/toast.js');
  return { bought, open, hasToast: typeof T.showToast === 'function' };
});
check(setup.bought && setup.open, 'barber shop bought and open');

// Closes the day with the wallet set to `cash` rands just before the close.
const closeDay = (cash) => run(async (cashRands) => {
  const { G } = await import('/src/game.js');
  const { simulationTick } = await import('/src/simulation.js');
  const { ECONOMY } = await import('/src/config.js');
  const { getBusinessRecord } = await import('/src/empire.js');
  const F = await import('/src/food.js');
  const D = await import('/src/distress.js');
  const toastsBefore = document.querySelectorAll('.toast, .mi-toast, #toast-container > *').length;
  const msgs = [];
  const box = document.getElementById('toast-container') || document.body;
  const obs = new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.textContent) msgs.push(n.textContent.trim()); });
  obs.observe(box, { childList: true, subtree: true });
  if (cashRands != null) G.money = cashRands;
  G.dayTicks = ECONOMY.day_ticks - 0.01;
  const day = G.day;
  for (let i = 0; i < 5 && G.day === day; i++) simulationTick(1);
  await new Promise(r => setTimeout(r, 50));
  obs.disconnect();
  const rec = getBusinessRecord('barber_shop');
  const y = F.foodLedger('barber_shop').yesterday;
  return {
    day: G.day, money: G.money, status: rec.status, closedFor: rec.closedFor, arrearsDays: rec.arrearsDays,
    owed: D.businessArrearsCents('barber_shop'), arrears: rec.arrears, costs: y?.costs, net: y?.netCents,
    revenue: y?.revenueCents, cogs: y?.cogsCents, loan: D.getLoan(), bankruptDays: G.empire.distress.bankruptDays,
    gameOver: G.gameOver, toasts: msgs, toastsBefore,
  };
}, cash);

console.log('no cash at the day close');
const d1 = await closeDay(0);
check(d1.money >= 0, 'cash did not go below zero', `R${d1.money}`);
check(d1.owed === 4500 && d1.arrears.rentCents === 2500 && d1.arrears.utilitiesCents === 2000, 'rent R25 and utilities R20 are owed', JSON.stringify(d1.arrears));
check(d1.costs?.rentCents === 0 && d1.costs?.utilitiesCents === 0 && d1.costs?.wagesCents === 0, 'the books show nothing paid', JSON.stringify(d1.costs));
check(d1.net === d1.revenue - d1.cogs, 'net = takings - supplies when nothing was paid');
check(d1.status === 'operational' && d1.arrearsDays === 1, 'still trading after one day in arrears');
check(d1.toasts.some(t => /landlord closes it in 2 day/.test(t)), 'warned: the landlord closes it in 2 days', d1.toasts.join(' | '));

const d2 = await closeDay(0);
check(d2.owed === 9000 && d2.status === 'operational', 'second day: R90 owed, still trading', `R${d2.owed / 100}`);
check(d2.toasts.some(t => /next day close/.test(t)), 'warned: closes at the next day close', d2.toasts.join(' | '));
const d3 = await closeDay(0);
check(d3.status === 'closed' && d3.closedFor === 'arrears', 'third day: the landlord closed it', `${d3.status}/${d3.closedFor}`);
check(d3.toasts.some(t => /landlord closed Barber Shop/.test(t)), 'told why it closed', d3.toasts.join(' | '));
check(d3.bankruptDays === 1, 'bankruptcy countdown started: nothing trading, money owed', `day ${d3.bankruptDays}`);
check(d3.toasts.some(t => /Bankrupt in 6 day/.test(t)), 'warned: bankrupt in 6 days unless paid');

const reopen = await run(async () => {
  const O = await import('/src/ownership.js');
  return O.openBusiness('barber_shop').reason;
});
check(reopen === 'arrears', 'cannot reopen while it owes rent', reopen);

// UI while closed.
const ui = await run(async () => {
  const { openGameSection } = await import('/src/ui/game-ui.js');
  openGameSection('businesses');
  await new Promise(r => setTimeout(r, 700));
  const text = document.body.innerText;
  return { closed: text.includes('Closed by landlord'), owes: /Closed by the landlord until R/.test(text), bankrupt: /Bankrupt in \d day/.test(text), borrow: text.includes('Borrow') };
});
check(ui.closed && ui.owes && ui.bankrupt && ui.borrow, 'Businesses panel shows the closure, what is owed, the countdown and Borrow', JSON.stringify(ui));
if (SHOT) {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(SHOT, Buffer.from(s.result.data, 'base64'));
  console.log(`  screenshot ${SHOT}`);
}

console.log('paying and reopening');
const pay = await run(async () => {
  const { G } = await import('/src/game.js');
  const D = await import('/src/distress.js');
  const O = await import('/src/ownership.js');
  G.money = 50;
  const part = D.payArrears('barber_shop');
  const partState = { paid: part.paidCents, left: part.leftCents, money: G.money, closedFor: D.businessArrearsCents('barber_shop') };
  G.money = 1000;
  const all = D.payArrears('barber_shop');
  const rec = (await import('/src/empire.js')).getBusinessRecord('barber_shop');
  const out = { part: partState, all, money: G.money, closedFor: rec.closedFor, reopen: O.openBusiness('barber_shop').ok, status: rec.status };
  return out;
});
check(pay.part.paid === 5000 && pay.part.left === 8500 && pay.part.money === 0, 'paying R50 of R135 leaves R85 owed', JSON.stringify(pay.part));
check(pay.all.ok && pay.all.cleared && pay.money === 1000 - 85, 'paying the rest clears it', `R${pay.money}`);
check(pay.closedFor === null && pay.reopen && pay.status === 'operational', 'reopened after paying');
const d4 = await closeDay(1000);
check(d4.owed === 0 && d4.arrearsDays === 0 && d4.bankruptDays === 0, 'next close: nothing owed, countdown reset');
check(d4.costs?.rentCents === 2500 + 2500 * 3 && d4.costs?.utilitiesCents === 2000 * 4, 'arrears paid by hand are booked with the day', JSON.stringify(d4.costs));

console.log('the loan');
const loan = await run(async () => {
  const { G } = await import('/src/game.js');
  const D = await import('/src/distress.js');
  const offer = D.checkLoan();
  const before = G.money;
  const r = D.takeLoan(offer.amounts[0]);
  return { offer: { ok: offer.ok, amounts: offer.amounts }, ok: r.ok, got: G.money - before, loan: r.loan, again: D.checkLoan().reason };
});
check(loan.offer.ok && loan.ok && Math.round(loan.got * 100) === loan.offer.amounts[0], 'borrowed the smallest amount on offer', `R${loan.got}`);
check(loan.again === 'has_loan', 'one loan at a time');
const due = loan.loan.nextDueDay;
let last;
for (let i = 0; i < 10; i++) {
  last = await closeDay(5000);
  if (last.day >= due) break;
}
check(last.loan && last.loan.paidCents === loan.loan.instalmentCents, 'first instalment collected on its day', JSON.stringify(last.loan));
check(last.toasts.some(t => /Loan repayment of/.test(t)), 'told about the repayment');
for (let i = 0; i < 10; i++) {
  last = await closeDay(0);
  if (last.loan?.missed) break;
}
check(last.loan?.missed === 1 && last.loan.lateFeesCents > 0, 'a missed instalment adds a late fee', JSON.stringify(last.loan));
check(last.toasts.some(t => /Loan repayment missed/.test(t)), 'told about the missed repayment');

console.log('save and reload');
const before = await run(async () => {
  const D = await import('/src/distress.js');
  const { getBusinessRecord } = await import('/src/empire.js');
  const rec = getBusinessRecord('barber_shop');
  return { arrears: rec.arrears, arrearsDays: rec.arrearsDays, closedFor: rec.closedFor, loan: D.getLoan(), saved: await (await import('/src/save.js')).saveNow('distress-check') };
});
check(before.saved === true, 'game saved');
await load();
await startGame(false);
const after = await run(async () => {
  const { G } = await import('/src/game.js');
  G.gameSpeed = 0;
  const D = await import('/src/distress.js');
  const { getBusinessRecord } = await import('/src/empire.js');
  const rec = getBusinessRecord('barber_shop');
  return { arrears: rec.arrears, arrearsDays: rec.arrearsDays, closedFor: rec.closedFor, loan: D.getLoan() };
});
const keep = ({ saved, ...x }) => x;
check(JSON.stringify(keep(before)) === JSON.stringify(after), 'arrears, closure and loan unchanged after reload', JSON.stringify(after));

console.log('bankruptcy');
const broke = await run(async () => {
  const O = await import('/src/ownership.js');
  const { getBusinessRecord } = await import('/src/empire.js');
  if (getBusinessRecord('barber_shop').status === 'operational') O.closeBusiness('barber_shop');
  return getBusinessRecord('barber_shop').status;
});
check(broke === 'closed', 'nothing trading');
let b;
const countdown = [];
for (let i = 0; i < 12; i++) {
  b = await closeDay(0);
  countdown.push(b.bankruptDays);
  if (b.gameOver) break;
}
const { DISTRESS } = await import('../src/business-config.js');
check(b.gameOver && countdown.at(-1) === DISTRESS.bankruptAfterDays, `bankrupt when the countdown reaches ${DISTRESS.bankruptAfterDays} days`, countdown.join(','));
check(countdown.every((n, i) => i === 0 || n === countdown[i - 1] + 1), 'the countdown ran one day per close');

check(errors.length === 0, 'no console errors', errors.length ? [...new Set(errors)].join(' | ') : '');
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
await shutdown(failures ? 1 : 0);
