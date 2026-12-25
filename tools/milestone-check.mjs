// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — upgrade milestone check (dev tool, Node, no deps)
//  Plays the live game in headless Chrome for each playable business
//  (spaza, Kota, barber) and checks premises upgrade milestones
//  (docs/GROWTH.md):
//    - no upgrade is available before every requirement is met
//    - the milestone is recorded as soon as the last one is met by a real
//      action (a day closing, a fitting bought, a hire), even when paused
//    - the "Building upgrade available" notice names the right business
//      and next stage, appears once, and opens the growth plan
//    - short of cash: the upgrade stays available and the shortfall shows
//    - buying shows the full confirmation, charges the cost, keeps staff
//      and stock, and changes how the business works
//    - save and reload keep the milestone, the seen notice, the level and
//      builders still at work; an older save without milestones loads
//  Most milestone figures (takings, customers, trading days) are set on
//  the ledger to stand in for weeks of trading; tools/e2e-check.mjs earns
//  spaza level 2 by trading.
//    node tools/milestone-check.mjs [--shot out.png]
//  Needs Google Chrome and python3. Exits 1 if a check fails.
// ═══════════════════════════════════════════════════════════════

import { startBrowser, sleep } from './cdp.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const SHOT = arg('shot', null);

const h = await startBrowser({ name: 'milestone' });
const { run, check } = h;

// Page helpers, installed after every load.
async function install() {
  await run(async () => {
    const [{ G }, E, O, M, L, B, F, R, growth, S] = await Promise.all([
      import('/src/game.js'), import('/src/empire.js'), import('/src/ownership.js'), import('/src/milestones.js'),
      import('/tools/scenario-lib.js'), import('/src/business.js'), import('/src/food.js'), import('/src/business-registry.js'),
      import('/src/ui/game-panels/growth.js'), import('/src/save.js'),
    ]);
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const nextReq = id => R.premisesLevel(R.getCatalogEntry(id), E.premisesLevelOf(id) + 1).requires;
    // Sets the ledger to meet `req` except the keys in `skip`.
    const seed = (id, req, skip = []) => {
      const led = E.ledgerFor(id);
      const set = (k, fn) => { if (req[k] && !skip.includes(k)) fn(req[k]); };
      set('businessRevenue', v => { led.lifetime.revenueCents = Math.max(led.lifetime.revenueCents, v * 100); });
      set('customersServed', v => { led.lifetime.sales = Math.max(led.lifetime.sales, v); });
      set('daysTrading', v => { led.stats.daysClosed = Math.max(led.stats.daysClosed, v); });
      set('profitableDays', v => { led.stats.profitableDays = Math.max(led.stats.profitableDays, v); });
      set('recentProfit', v => {
        for (let i = 0; i < v; i++) {
          led.history.push({ day: G.day, revenueCents: 60000, cogsCents: 30000, grossCents: 30000, expensesCents: 20000, netCents: 10000, sales: 12, lostSales: 0 });
        }
      });
      set('fittings', list => {
        for (const f of list) {
          const c = E.checkUpgrade(id, f);
          if (c.reason === 'cant_afford') G.money += c.upgrade.cost;
          E.buyUpgrade(id, f);
        }
      });
    };
    const notices = text => (G.notices.items || []).filter(n => n.text === text).length;
    const cards = () => [...document.querySelectorAll('.mi-milestone')];
    const clickText = (root, text) => [...root.querySelectorAll('button')].find(b => b.textContent.includes(text))?.click();
    const dismissDialogs = async () => {
      for (let i = 0; i < 5 && document.getElementById('mi-dialog'); i++) {
        [...document.querySelectorAll('#mi-dialog button')].pop()?.click();
        await wait(200);
      }
    };
    const tick = n => { for (let i = 0; i < n; i++) simulationTick(0); };
    const { simulationTick } = await import('/src/simulation.js');
    window.__m = { G, E, O, M, L, B, F, R, growth, S, wait, nextReq, seed, notices, cards, clickText, dismissDialogs, tick };
  });
}

async function reload() {
  await h.load();
  await h.play();
  await run(async () => { (await import('/src/game.js')).G.gameSpeed = 0; });
  await install();
  await run(() => window.__m.dismissDialogs());
}

// What a business can do: customers a day, places to work, stock space.
const CAPACITY = (id) => {
  const { E, F, B } = window.__m;
  const def = id === 'spaza_shop' ? B.getBusinessDef() : F.foodDef(id);
  return {
    perDay: Math.round(def.customers.perDay * 100) / 100,
    places: E.getWorkstations(id).reduce((t, s) => t + s.capacity, 0),
    stockCap: (def.products || []).reduce((t, p) => t + (p.storeCap || 0) + (p.shelfCap || 0), 0),
    maxVisitors: def.customers.maxVisitors || 0,
  };
};

// The notice and the panel it opens, shared by every business.
async function noticeChecks(id) {
  const seen = await run(async (bid) => {
    const { G, E, M, R, notices, cards, tick, wait } = window.__m;
    const entry = R.getCatalogEntry(bid);
    const next = R.premisesLevel(entry, E.premisesLevelOf(bid) + 1);
    const card = cards()[0];
    const text = card?.textContent || '';
    const noticeText = G.notices.items.filter(n => n.text.includes(entry.name) && n.text.includes(next.title)).map(n => n.text)[0] || '';
    for (let i = 0; i < 5; i++) M.checkMilestones();
    tick(120);
    await wait(300);
    return {
      cards: cards().length, title: text.includes('BUILDING UPGRADE AVAILABLE!'), business: text.includes(entry.name),
      stage: text.includes(next.title), cost: text.includes(`R${next.cost.toLocaleString('en-ZA').replace(/\u00a0/g, ' ')}`) || /Upgrade cost: R/.test(text),
      noticeCount: notices(noticeText), next: next.title, nextLevel: next.level,
      ready: !!M.upgradeReady(bid), plot: M.upgradeReadyPlots().has(E.getBusinessRecord(bid).plotId),
    };
  }, id);
  check(seen.cards === 1 && seen.title, `${id}: "Building upgrade available" notice shown`);
  check(seen.business && seen.stage, `${id}: it names the business and the next stage (${seen.next})`);
  check(seen.cost, `${id}: it shows the upgrade cost`);
  check(seen.noticeCount === 1, `${id}: notified once, even after repeated checks`, `${seen.noticeCount} notices`);
  check(seen.ready && seen.plot, `${id}: upgrade indicator on the business and its plot`);

  const panel = await run(async (bid) => {
    const { cards, clickText, wait } = window.__m;
    clickText(cards()[0], 'View upgrade');
    await wait(500);
    const sheet = document.querySelector('.mi-sheet');
    const text = sheet?.textContent || '';
    return { open: !!sheet && document.body.classList.contains('mi-sheet-open'), ready: text.includes('Upgrade ready'), cards: cards().length };
  }, id);
  check(panel.open && panel.ready, `${id}: "View upgrade" opens the growth plan with the upgrade marked`);
  check(panel.cards === 0, `${id}: the notice closes`);
  return seen.nextLevel;
}

// Short of cash, then the confirmed purchase, shared by every business.
async function buyChecks(id, { expectDowntime, nextLevel }) {
  const poor = await run(async (bid) => {
    const { G, E, M, growth, wait } = window.__m;
    const next = E.checkPremisesUpgrade(bid).next;
    G.money = next.cost - 250;
    const before = { money: G.money, level: E.premisesLevelOf(bid) };
    const check1 = E.checkPremisesUpgrade(bid);
    const res = await growth.confirmPremisesUpgrade(bid);
    await wait(100);
    const why = document.querySelector('.mi-sheet')?.textContent || '';
    return {
      reason: check1.reason, shortfall: check1.shortfall, res: res?.reason, ready: !!M.upgradeReady(bid),
      unchanged: G.money === before.money && E.premisesLevelOf(bid) === before.level, dialog: !!document.getElementById('mi-dialog'),
      shown: /You need R/.test(why),
    };
  }, id);
  check(poor.reason === 'cant_afford' && poor.shortfall === 250, `${id}: short of cash reports the R250 still needed`);
  check(poor.res === 'cant_afford' && poor.unchanged && !poor.dialog, `${id}: nothing is bought or charged without the cash`);
  check(poor.ready, `${id}: the upgrade stays available`);

  const before = await run(CAPACITY, id);
  const bought = await run(async (bid) => {
    const { G, E, growth, wait, L } = window.__m;
    const next = E.checkPremisesUpgrade(bid).next;
    G.money = next.cost + 5000;
    const staff = E.staffOf(bid).length;
    const stockCents = E.getPortfolio().find(p => p.id === bid).stockCents;
    const cash = G.money;
    const done = growth.confirmPremisesUpgrade(bid);
    let body = '';
    for (let i = 0; i < 20 && !document.getElementById('mi-dialog'); i++) await wait(50);
    body = document.querySelector('#mi-dialog .mi-dialog-body')?.textContent || '';
    [...document.querySelectorAll('#mi-dialog .mi-dialog-actions button')].pop()?.click();
    const res = await done;
    const paid = Math.round((cash - G.money) * 100) / 100;
    const building = (await import('/src/world.js')).premisesBuildsLeft()[bid] || 0;
    L.finishBuilders();
    return {
      ok: res?.ok, level: E.premisesLevelOf(bid), cost: next.cost, paid,
      staffSame: E.staffOf(bid).length === staff, stockSame: E.getPortfolio().find(p => p.id === bid).stockCents === stockCents,
      body, building, ready: !!(await import('/src/milestones.js')).upgradeReady(bid),
    };
  }, id);
  const after = await run(CAPACITY, id);
  check(bought.ok && bought.level === nextLevel, `${id}: bought level ${bought.level} after confirming`);
  check(bought.paid === bought.cost, `${id}: charged exactly R${bought.cost}`, `paid R${bought.paid}`);
  check(/Estimates, not guaranteed/.test(bought.body) && /Running cost|running costs/.test(bought.body), `${id}: confirmation shows running costs and labelled estimates`);
  check(expectDowntime ? /builders close the premises for about/.test(bought.body) && bought.building > 0 : /Downtime: none/.test(bought.body),
    `${id}: confirmation states the downtime (${expectDowntime ? 'builders close it' : 'none'})`);
  check(bought.staffSame && bought.stockSame, `${id}: staff and stock kept through the upgrade`);
  const grew = after.perDay > before.perDay || after.places > before.places || after.stockCap > before.stockCap;
  check(grew, `${id}: the business can do more`, `customers ${before.perDay}→${after.perDay}, places ${before.places}→${after.places}, stock space ${before.stockCap}→${after.stockCap}`);
  check(!bought.ready, `${id}: indicator gone once bought`);
}

await h.fresh();
await install();

// ─── Spaza: the last requirement is a trading day closing ──────
console.log('spaza');
const spaza = await run(async () => {
  const { G, E, M, L, nextReq, seed } = window.__m;
  G.money += 60000;
  L.openSpaza({ cash: 0 });
  L.finishBuilders();
  const id = 'spaza_shop';
  const out = { opened: E.isOperational(id), early: M.checkMilestones().length, earlyReason: E.checkPremisesUpgrade(id).reason };
  const req = nextReq(id);
  seed(id, req, ['daysTrading']);
  E.ledgerFor(id).stats.daysClosed = req.daysTrading - 1;
  out.oneShort = M.checkMilestones().length;
  out.oneShortReady = !!M.upgradeReady(id);
  L.tradeDays(1, { seedWith: 7, eachDay: L.restockSpaza });
  // The game loop keeps running after the close (checks every 30 frames).
  window.__m.tick(31);
  out.days = E.ledgerFor(id).stats.daysClosed;
  out.reached = (G.empire.milestones.reached.find(m => m.businessId === id && m.level === 2) || null);
  out.need = req.daysTrading;
  return out;
});
check(spaza.opened, 'spaza open');
check(spaza.early === 0 && spaza.earlyReason === 'locked', 'spaza: no upgrade before the milestone');
check(spaza.oneShort === 0 && !spaza.oneShortReady, 'spaza: one trading day short, still not available');
check(spaza.reached?.notified === true && spaza.days === spaza.need, `spaza: reached when day ${spaza.need} of trading closes`, JSON.stringify(spaza.reached));
await buyChecks('spaza_shop', { expectDowntime: false, nextLevel: await noticeChecks('spaza_shop') });
const spazaScene = await run(async () => {
  const S = await import('/src/renderer/scene.js');
  for (let i = 0; i < 40; i++) {
    const s = S.collectScenes().find(x => x.room.premisesOf === 'spaza_shop');
    if (s?.id === 'spaza_improved') return s.id;
    await window.__m.wait(100);
  }
  return S.collectScenes().find(x => x.room.premisesOf === 'spaza_shop')?.id || null;
});
check(spazaScene === 'spaza_improved', 'spaza level 2 is drawn with the improved spaza art', spazaScene);

// ─── Kota: the last requirement is buying the second fryer ─────
console.log('kota');
const kota = await run(async () => {
  const { G, E, M, L, nextReq, seed, tick, cards } = window.__m;
  G.money += 400000;
  const id = 'kota_takeaway';
  const open = L.buyKota();
  const req = nextReq(id);
  seed(id, req, ['fittings']);
  const out = { open: open.ok, early: M.checkMilestones().length, reason: E.checkPremisesUpgrade(id).reason };
  out.missing = E.checkPremisesUpgrade(id).requirements.items.filter(i => !i.met).map(i => i.type);
  E.buyUpgrade(id, 'second_fryer');
  G.gameSpeed = 0;
  tick(31);
  out.reached = !!G.empire.milestones.reached.find(m => m.businessId === id && m.level === 2);
  out.cards = cards().length;
  return out;
});
check(kota.open, 'kota open');
check(kota.early === 0 && kota.reason === 'locked' && kota.missing.join() === 'fitting', 'kota: not available while the second fryer is missing');
check(kota.reached && kota.cards === 1, 'kota: reached the moment the fryer is bought, while paused');

// Seen, not bought, then saved and reloaded.
const kotaNext = await noticeChecks('kota_takeaway');
const kotaSaved = await run(() => {
  const { G, S, notices } = window.__m;
  const text = G.notices.items.find(n => n.text.includes('Kota'))?.text;
  return { saved: S.saveNow('milestone-check'), text, count: notices(text) };
});
await reload();
const kotaLoaded = await run(async (text) => {
  const { G, M, notices, cards, tick, wait } = window.__m;
  M.checkMilestones();
  tick(90);
  await wait(400);
  const m = G.empire.milestones.reached.find(x => x.businessId === 'kota_takeaway' && x.level === 2);
  return { m, ready: !!M.upgradeReady('kota_takeaway'), cards: cards().length, count: notices(text), spazaLevel: G.empire.businesses.spaza_shop.level };
}, kotaSaved.text);
check(kotaSaved.saved, 'saved with the Kota upgrade waiting');
check(kotaLoaded.m?.notified === true && kotaLoaded.ready, 'reload: the Kota milestone is still reached and available');
check(kotaLoaded.cards === 0 && kotaLoaded.count === kotaSaved.count, 'reload: the notice is not shown again');
check(kotaLoaded.spazaLevel === 2, 'reload: the spaza keeps its new level');

await buyChecks('kota_takeaway', { expectDowntime: true, nextLevel: kotaNext });

// Builders still at work survive a save.
const mid = await run(async () => {
  const { G, E, S, L, M } = window.__m;
  const id = 'kota_takeaway';
  M.recordMilestone(id, 3, { quiet: true });
  for (const f of ['till_point', 'chip_warmer']) { G.money += 5000; E.buyUpgrade(id, f); }
  G.money += 100000;
  const O = await import('/src/ownership.js');
  const r = O.upgradePremises(id);
  const W = await import('/src/world.js');
  const left = W.premisesBuildsLeft()[id] || 0;
  return { ok: r.ok, left, saved: S.saveNow('milestone-check-build') };
});
await reload();
const resumed = await run(async () => {
  const { E, L } = window.__m;
  const W = await import('/src/world.js');
  const left = W.premisesBuildsLeft().kota_takeaway || 0;
  const done = L.finishBuilders();
  return { left, level: E.premisesLevelOf('kota_takeaway'), done };
});
check(mid.ok && mid.left > 0 && mid.saved, `kota level 3 bought, builders at work (${mid.left} ticks left)`);
check(resumed.level === 3 && resumed.left > 0 && resumed.left <= mid.left, `reload: builders carry on (${resumed.left} ticks left)`);
check(resumed.done, 'builders finish after the reload');

// ─── Barber: the last requirement is hiring a second barber ────
console.log('barber');
const barber = await run(async () => {
  const { G, E, M, O, L, nextReq, seed, tick, cards } = window.__m;
  G.money += 200000;
  const id = 'barber_shop';
  const open = L.buyOrderBusiness(id);
  const req = nextReq(id);
  seed(id, req, ['staff']);
  const out = { open: open.ok, staff: E.staffOf(id).length, early: M.checkMilestones().length };
  out.missing = E.checkPremisesUpgrade(id).requirements?.items.filter(i => !i.met).map(i => i.type) || [];
  const hired = O.hireStaff(id, 'barber');
  tick(31);
  out.hired = hired.ok;
  out.reached = !!G.empire.milestones.reached.find(m => m.businessId === id && m.level === 2);
  out.cards = cards().length;
  return out;
});
check(barber.open, 'barber open');
check(barber.early === 0 && barber.missing.join() === 'staff', `barber: not available with ${barber.staff} barber`);
check(barber.hired && barber.reached && barber.cards === 1, 'barber: reached the moment the second barber is hired');
await buyChecks('barber_shop', { expectDowntime: true, nextLevel: await noticeChecks('barber_shop') });

// ─── An older save without milestones ──────────────────────────
const old = await run(async () => {
  const { G, E } = window.__m;
  const F = await import('/src/save-format.js');
  const { SAVE_CONFIG } = await import('/src/save-config.js');
  const S = await import('/src/save.js');
  S.saveNow('milestone-check-old');
  const dec = F.decodeSave(localStorage.getItem(SAVE_CONFIG.storageKey));
  const data = dec.save.data;
  delete data.empire.milestones;
  localStorage.setItem(SAVE_CONFIG.storageKey, F.encodeSave(data, { savedAt: Date.now(), lastActiveAt: Date.now(), sessionId: 'old' }));
  localStorage.removeItem(SAVE_CONFIG.backupKey);
  return {
    levels: Object.fromEntries(E.ownedBusinessIds().map(id => [id, E.premisesLevelOf(id)])),
    staff: G.agents.filter(a => a.roleKey !== 'ceo').length,
  };
});
await reload();
const oldLoaded = await run(() => {
  const { G, E } = window.__m;
  return {
    levels: Object.fromEntries(E.ownedBusinessIds().map(id => [id, E.premisesLevelOf(id)])),
    staff: G.agents.filter(a => a.roleKey !== 'ceo').length,
    milestones: Array.isArray(G.empire.milestones?.reached),
  };
});
check(JSON.stringify(oldLoaded.levels) === JSON.stringify(old.levels), 'older save: every business keeps its level', JSON.stringify(oldLoaded.levels));
check(oldLoaded.staff === old.staff && oldLoaded.milestones, `older save: staff kept (${oldLoaded.staff}), milestones start empty`);

if (SHOT) {
  await run(async () => {
    const { G, M } = window.__m;
    G.empire.milestones.reached = G.empire.milestones.reached.filter(m => !(m.businessId === 'spaza_shop' && m.level === 3));
    M.recordMilestone('spaza_shop', 3);
    M.checkMilestones();
  });
  await sleep(800);
  await h.screenshot(SHOT);
  console.log(`  screenshot: ${SHOT}`);
}

check(h.errors.length === 0, 'no console errors', h.errors.slice(0, 3).join(' | '));
console.log(h.failures ? `\n${h.failures} check(s) failed` : '\nall milestone checks passed');
await h.shutdown();
