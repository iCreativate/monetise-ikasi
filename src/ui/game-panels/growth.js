// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Growth panel
// ═══════════════════════════════════════════════════════════════
// One owned business's growth plan: recent performance, every premises
// level with what it really changes (customers, room, stock space, items,
// workstation places, roles, running cost) and its requirements, an
// estimate for the next level, and every fitting with what it adds.
// All numbers come from the catalogue and the ledger (docs/GROWTH.md).

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { getGrowth, buyUpgrade } from '../../empire.js';
import { upgradePremises } from '../../ownership.js';
import { formatMoney } from '../../format.js';
import { showToast } from '../toast.js';
import { el, button, card, chip, section, fill } from '../ui-kit.js';
import { confirmPurchase } from './decision-ui.js';

const S = GAME_UI.strings.growth;
const A = GAME_UI.art;

let g = null;

const rands = cents => formatMoney(cents / 100);
const signed = (n, fmt = String) => (n > 0 ? `+${fmt(n)}` : fmt(n));

function line(text, cls = 'mi-card-sub') {
  return el('div', cls, text);
}

function requirementText(req) {
  if (req.type === 'totalRevenue') return fill(S.reqRevenue, { need: formatMoney(req.need), have: formatMoney(Math.floor(req.have)) });
  if (req.type === 'level') return fill(S.reqLevel, { need: req.need, have: req.have });
  return fill(S.reqOwns, { need: req.need });
}

// The concrete changes a level brings compared with today.
function changeLines(l) {
  const c = l.change;
  const out = [];
  if (Math.round(c.perDay)) out.push(fill(S.chCustomers, { from: Math.round(l.perDay - c.perDay), to: Math.round(l.perDay) }));
  if (c.maxInside) out.push(fill(S.chInside, { from: l.maxInside - c.maxInside, to: l.maxInside }));
  if (c.maxVisitors) out.push(fill(S.chVisitors, { from: l.maxVisitors - c.maxVisitors, to: l.maxVisitors }));
  if (c.shelfCap) out.push(fill(S.chShelf, { from: l.shelfCap - c.shelfCap, to: l.shelfCap }));
  if (c.stockCap) out.push(fill(S.chStock, { from: l.stockCap - c.stockCap, to: l.stockCap }));
  for (const st of c.stations) out.push(fill(S.chStation, { name: st.name, from: st.from, to: st.capacity }));
  if (c.newItems.length) out.push(fill(S.chItems, { items: c.newItems.join(', ') }));
  if (l.roles.length) out.push(fill(S.chRoles, { roles: l.roles.join(', ') }));
  if (c.upkeepPerDay) out.push(fill(S.chUpkeep, { amount: signed(c.upkeepPerDay, formatMoney) }));
  return out;
}

function estimateLines(e) {
  if (!e?.enough) return [fill(S.estNotEnough, { days: e?.days || 0, min: e?.minDays || 3 })];
  const out = [fill(S.estNow, { days: e.days, gross: rands(e.avgGrossCents), net: rands(e.avgNetCents) })];
  out.push(fill(S.estGain, { gross: signed(e.extraGrossCents, rands), cost: rands(e.extraCostCents), net: signed(e.extraNetCents, rands) }));
  out.push(e.paybackDays ? fill(S.estPayback, { days: e.paybackDays }) : S.estNoPayback);
  out.push(S.estWarning);
  return out;
}

async function confirmLevel(l) {
  const ok = await confirmPurchase({
    title: fill(S.confirmTitle, { title: l.title }),
    intro: fill(S.confirmBody, { amount: formatMoney(l.cost), upkeep: formatMoney(l.change.upkeepPerDay) }),
    costRands: l.cost, upkeepPerDay: l.change.upkeepPerDay || 0,
    confirmLabel: fill(S.upgradeFor, { amount: formatMoney(l.cost) }), art: A.upgrade,
  });
  if (!ok) return;
  const res = upgradePremises(g.id);
  if (res.ok) showToast(fill(S.upgraded, { title: res.premises.title }), { kind: 'success' });
  else showToast(`❌ ${S.reasons[res.reason] || res.reason}`);
}

function levelCard(l, max) {
  const c = card({ art: A.upgrade, title: fill(S.levelTitle, { level: l.level, max, title: l.title }), sub: l.text, cls: 'mi-site' });
  const tone = { done: 'neutral', current: 'good', next: 'info', later: 'neutral' }[l.state];
  c.tail.append(chip(S.state[l.state], tone));
  if (l.state === 'current') return c.root;
  if (l.state !== 'done') {
    c.body.append(line(fill(S.cost, { amount: formatMoney(l.cost) })));
    for (const t of changeLines(l)) c.body.append(line(`• ${t}`));
  }
  if (l.state === 'next') {
    for (const t of estimateLines(l.estimate)) c.body.append(line(t, 'mi-note'));
    const check = l.check;
    if (check.ok) {
      c.body.append(button(fill(S.upgradeFor, { amount: formatMoney(l.cost) }), { variant: 'green', small: true, onClick: () => confirmLevel(l) }));
    } else {
      const why = check.reason === 'locked'
        ? check.requirements.items.filter(i => !i.met).map(requirementText).join(' · ')
        : check.reason === 'cant_afford' ? fill(S.reasons.cant_afford, { amount: formatMoney(check.shortfall) })
          : S.reasons[check.reason] || check.reason;
      c.body.append(line(why, 'mi-note mi-note-warn'));
    }
  }
  if (l.state === 'later' && l.requirements) {
    const missing = l.requirements.items.filter(i => !i.met).map(requirementText);
    c.body.append(line(missing.length ? fill(S.needsFirst, { prev: l.level - 1, more: missing.join(' · ') }) : fill(S.needsPrev, { prev: l.level - 1 }), 'mi-note'));
  }
  return c.root;
}

function fittingCard(f) {
  const u = f.upgrade;
  const c = card({ art: A.upgrade, title: u.title, sub: u.text });
  const adds = [];
  for (const st of f.adds.stations) adds.push(fill(S.fitStation, { n: st.places, name: st.name }));
  if (f.adds.roles.length) adds.push(fill(S.fitRoles, { roles: f.adds.roles.join(', ') }));
  if (u.effects?.upkeepPerDay) adds.push(fill(S.chUpkeep, { amount: signed(u.effects.upkeepPerDay, formatMoney) }));
  for (const t of adds) c.body.append(line(`• ${t}`));
  if (f.owned) {
    c.tail.append(chip(S.owned, 'good'));
  } else if (f.check.ok) {
    c.tail.append(button(formatMoney(u.cost), {
      variant: 'green', small: true,
      onClick: async () => {
        const D = GAME_UI.strings.decide;
        const upkeep = u.effects?.upkeepPerDay || 0;
        const ok = await confirmPurchase({
          title: fill(D.fitTitle, { item: u.title }),
          intro: fill(D.fitBody, { amount: formatMoney(u.cost), upkeep: signed(upkeep, formatMoney) }),
          costRands: u.cost, upkeepPerDay: upkeep,
          confirmLabel: formatMoney(u.cost), art: A.upgrade,
        });
        if (!ok) return;
        const res = buyUpgrade(g.id, u.id);
        if (res.ok) showToast(fill(S.bought, { title: u.title }), { kind: 'success' });
      },
    }));
  } else {
    c.tail.append(chip(formatMoney(u.cost), 'neutral'));
    const why = f.check.reason === 'premises_level' ? fill(S.fitLevel, { level: u.minLevel })
      : f.check.reason === 'requires' ? fill(S.fitRequires, { name: g.data.entry.upgrades.find(x => x.id === u.requires)?.title || u.requires })
        : f.check.reason === 'cant_afford' ? fill(S.reasons.cant_afford, { amount: formatMoney(u.cost - G.money) })
          : S.reasons[f.check.reason] || f.check.reason;
    c.body.append(line(why, 'mi-note'));
  }
  return c.root;
}

function build() {
  const d = getGrowth(g.id);
  g.data = d;
  if (!d) { g.view.replaceChildren(line(S.notOwned, 'mi-note')); return; }
  const p = d.performance;
  const nodes = [section(S.now)];
  const head = el('div', 'mi-workforce');
  head.append(el('div', 'mi-card-title', fill(S.levelTitle, { level: d.level, max: d.maxLevel, title: d.premises?.title || '' })));
  head.append(line(p.days
    ? fill(S.perf, { days: p.days, revenue: rands(p.revenueCents), net: rands(p.netCents), sales: p.sales, lost: p.lostSales })
    : S.perfNone));
  head.append(line(fill(S.team, {
    n: p.employees,
    stations: p.stations.filter(st => st.capacity > 0).map(st => `${st.name} ${st.used}/${st.capacity}`).join(', ') || '–',
  })));
  nodes.push(head);
  if (d.levels.length > 1) {
    nodes.push(section(S.levels));
    for (const l of d.levels) nodes.push(levelCard(l, d.maxLevel));
  }
  if (d.fittings.length) {
    nodes.push(section(S.fittings));
    for (const f of d.fittings) nodes.push(fittingCard(f));
  }
  nodes.push(line(S.note, 'mi-note'));
  g.view.replaceChildren(...nodes);
}

function signature() {
  const d = getGrowth(g.id);
  if (!d) return 'none';
  return JSON.stringify([d.level, d.performance, d.levels.map(l => [l.state, l.check?.ok, l.check?.reason, l.requirements?.met]),
    d.fittings.map(f => [f.owned, f.check.ok, f.check.reason]), Math.floor(G.money / 500)]);
}

function mount(view) {
  g = { view, id: null, sig: '' };
}

function show(id) {
  if (!g) return;
  g.id = id;
  g.sig = signature();
  build();
}

function refresh() {
  if (!g?.id) return;
  const sig = signature();
  if (sig === g.sig) return;
  g.sig = sig;
  build();
}

export const growthPanel = {
  id: 'growth',
  nav: 'businesses',
  title: S.title,
  subtitle: () => g?.data?.entry?.name || '',
  icon: () => A.upgrade,
  mount,
  show,
  refresh,
};
