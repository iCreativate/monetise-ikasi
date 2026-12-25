// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Business opportunity sheet
// ═══════════════════════════════════════════════════════════════
// Everything the catalogue knows about one business: its price and
// whether it can be bought, where it goes, what it costs to open and run,
// expected demand and takings, what it sells, who works there, who buys,
// its upgrade path, what is needed to unlock it and the state of its
// artwork. Buying happens here; planned businesses are information only.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { TOWNSHIP_WORLD } from '../../world-config.js';
import { BUSINESSES } from '../../business-config.js';
import { MISSING_SYSTEM_TEXT } from '../../business-catalog.js';
import {
  getCatalogEntry, staffRoles, equipmentCost, plannedRunningCost, startupCost,
} from '../../business-registry.js';
import { getOpportunities, plotStatus } from '../../empire.js';
import { checkBusinessPurchase, buyBusiness } from '../../ownership.js';
import { formatMoney } from '../../format.js';
import { showToast } from '../toast.js';
import { el, card, chip, section, keyValueList, button, setText, fill, confirmDialog } from '../ui-kit.js';
import { openPanel } from '../sheet.js';
import { focusTiles } from './focus.js';

const S = GAME_UI.strings.opportunity;
const B = GAME_UI.strings.businesses;
export const STATE_TONE = { owned: 'good', ready: 'good', cant_afford: 'warn', locked: 'locked', coming_soon: 'info' };
export const STATUS_TONE = {
  available: 'neutral', purchased: 'info', under_setup: 'info', ready_to_open: 'good', operational: 'good', closed: 'warn',
};
const W = TOWNSHIP_WORLD.strings;

let r = null;

export function businessArt(entry) {
  const sprite = entry.assets.building.status === 'ready' ? entry.assets.building.sprite : null;
  return sprite ? fill(GAME_UI.buildingPreview, { sprite }) : entry.assets.icon;
}

export function requirementLabel(item) {
  if (item.type === 'owns') return fill(S.req.owns, { name: getCatalogEntry(item.need)?.name || item.need });
  if (item.type === 'totalRevenue') return fill(S.req.totalRevenue, { need: formatMoney(item.need) });
  return fill(S.req[item.type] || item.type, { need: item.need });
}

function requirementValue(item) {
  if (item.met) return '✓';
  if (item.type === 'totalRevenue') return `${formatMoney(Math.min(item.have, item.need))} / ${formatMoney(item.need)}`;
  if (item.type === 'level') return `${item.have} / ${item.need}`;
  return '✗';
}

export function stateChip(state) {
  return chip(B.states[state], STATE_TONE[state]);
}

// keyValueList from [label, value] pairs.
function pairs(list) {
  const kv = keyValueList(list.map(([label], i) => [String(i), label]));
  list.forEach(([, value], i) => setText(kv.refs[i], value));
  return kv;
}

function build(view, entry) {
  view.replaceChildren();
  const def = BUSINESSES[entry.playableDef] || null;

  const hero = card({ art: businessArt(entry), title: entry.name, sub: entry.tagline, cls: 'mi-hero' });
  r.chip = stateChip('coming_soon');
  hero.tail.append(r.chip);
  view.append(hero.root);

  r.statusNote = el('div', 'mi-note');
  view.append(r.statusNote);
  if (entry.missingSystems.length) {
    const list = el('ul', 'mi-missing');
    for (const m of entry.missingSystems) list.append(el('li', '', MISSING_SYSTEM_TEXT[m] || m));
    r.missing = list;
    view.append(list);
  }

  const plot = TOWNSHIP_WORLD.plots.find(p => p.id === entry.location.plotId);

  // ── Buying ──
  view.append(section(S.buyTitle));
  r.availability = el('div', 'mi-note');
  const buy = keyValueList([
    ['price', S.price], ['equipment', S.equipmentTotal], ['stock', S.minStock],
    ['working', S.workingCapital], ['startup', S.startupTotal], ['after', S.afterBuying],
  ]);
  r.buy = buy.refs;
  setText(r.buy.equipment, formatMoney(equipmentCost(entry)));
  setText(r.buy.stock, formatMoney(entry.setup?.minStockValue || 0));
  setText(r.buy.working, formatMoney(plannedRunningCost(entry) * 3));
  r.capitalWarn = el('div', 'mi-note mi-note-warn');
  r.buyBtn = button('', { variant: 'green', onClick: () => confirmBuy(entry) });
  r.manageBtn = button(S.manageButton, { variant: 'orange', onClick: () => openPanel('business', entry.id) });
  view.append(r.availability, buy.root, r.capitalWarn, r.buyBtn, r.manageBtn);

  // ── Estimates ──
  const roles = staffRoles(entry);
  const wages = roles.reduce((sum, x) => sum + x.wagePerDay * (x.planned || 0), 0);
  const est = entry.estimates;
  const range = (pair, fmt) => (pair ? fill(S.demandValue, { min: fmt(pair[0]), max: fmt(pair[1]) }) : '—');
  view.append(section(S.estimates), pairs([
    [S.rent, formatMoney(entry.operating?.rentPerDay || 0)],
    [S.wages, formatMoney(wages)],
    [S.utilities, formatMoney(entry.operating?.utilitiesPerDay || 0)],
    [S.runningTotal, formatMoney(plannedRunningCost(entry))],
    [S.demand, range(est?.customersPerDay, n => n)],
    [S.revenueRange, range(est?.revenuePerDay, n => formatMoney(n))],
  ]).root, el('div', 'mi-note', S.estimatesNote));

  view.append(section(S.location));
  if (plot) {
    const c = card({
      art: GAME_UI.plotArt[plot.kind],
      title: W.plotKinds[plot.kind]?.title || plot.id,
      sub: fill(S.plotSize, { w: plot.w, h: plot.h }),
    });
    r.plotChip = chip('', 'neutral');
    c.tail.append(r.plotChip, button(S.viewSite, { variant: 'cream', small: true, onClick: () => focusTiles(plot) }));
    r.plot = plot;
    view.append(c.root);
  }

  view.append(section(S.requirements));
  r.reqRoot = el('div');
  view.append(r.reqRoot);

  view.append(section(S.costs));
  const land = plot?.price || 0;
  view.append(pairs([
    [S.land, formatMoney(land)],
    ...(entry.equipment || []).map(e => [e.name, formatMoney(e.cost)]),
    [S.minStock, formatMoney(entry.setup?.minStockValue || 0)],
    [S.total, formatMoney(startupCost(entry, plot, 'available'))],
  ]).root);

  const menu = def?.menu || entry.products;
  if (def?.products) {
    view.append(section(S.products), el('div', 'mi-note', fill(S.spazaProducts, { n: def.products.length })));
  } else if (menu) {
    view.append(section(entry.model === 'service' ? S.services : S.menu), pairs(menu.map(p => [p.name, formatMoney(p.price)])).root);
  } else {
    view.append(section(S.services), pairs(entry.services.map(x => [
      `${x.name} · ${fill(S.serviceTime, { minutes: x.minutes })}`, formatMoney(x.price),
    ])).root);
  }
  const stock = entry.ingredients || entry.consumables;
  if (stock) {
    view.append(section(S.stock), pairs(stock.map(x => [x.name, fill(S.unitCost, { amount: formatMoney(x.unitCost, { cents: true }) })])).root);
  }

  view.append(section(S.staff), pairs(roles.map(x => [
    x.title, fill(S.wagePerDay, { amount: formatMoney(x.wagePerDay) }),
  ])).root);

  const types = entry.customers?.types || def?.customers.roster || [];
  view.append(section(S.customers), pairs(types.map(t => [
    t.profile || t.label || t.characterId,
    t.budget ? `${formatMoney(t.budget[0])}–${formatMoney(t.budget[1])}` : '',
  ])).root);

  view.append(section(S.upgrades), pairs(entry.upgrades.map(u => [
    u.requires ? `${u.title} (${fill(S.upgradeNeeds, { name: getCatalogEntry(entry.id).upgrades.find(x => x.id === u.requires)?.title })})` : u.title,
    formatMoney(u.cost),
  ])).root);

  view.append(section(S.artwork), pairs(Object.entries(entry.assets)
    .filter(([, a]) => a && typeof a === 'object' && a.status)
    .map(([k, a]) => [S.artLabels[k] || k, S.artStatus[a.status] || a.status])).root);
}

function workingCapitalWarning(entry, price) {
  const after = G.money - (price || 0);
  if (after < 0) return '';
  const setup = equipmentCost(entry) + (entry.setup?.minStockValue || 0);
  const working = plannedRunningCost(entry) * 3;
  if (after < setup) return fill(S.warnSetup, { after: formatMoney(after), setup: formatMoney(setup) });
  if (after < setup + working) return fill(S.warnTight, { after: formatMoney(after), working: formatMoney(working) });
  return '';
}

async function confirmBuy(entry) {
  const check = checkBusinessPurchase(entry.id);
  if (!check.ok) {
    if (check.reason === 'cant_afford') showToast(fill(S.availability.cant_afford, { short: formatMoney(check.shortfall) }), { kind: 'warning' });
    return;
  }
  const plotId = entry.location.plotId;
  const plot = TOWNSHIP_WORLD.plots.find(p => p.id === plotId);
  const price = formatMoney(check.price);
  const baseBody = fill(S.confirmBody, {
    price,
    after: formatMoney(G.money - check.price),
    startup: formatMoney(startupCost(entry, plot, plotStatus(plotId))),
  });
  const warn = workingCapitalWarning(entry, check.price);
  const ok = await confirmDialog({
    title: fill(S.confirmTitle, { name: entry.name }),
    body: warn ? `${baseBody}\n\n${warn}` : baseBody,
    confirmLabel: fill(S.confirmButton, { price }),
    art: businessArt(entry),
  });
  if (!ok) return;
  const res = buyBusiness(entry.id);
  if (!res.ok) {
    if (res.reason === 'cant_afford') showToast(fill(S.availability.cant_afford, { short: formatMoney(res.shortfall) }), { kind: 'warning' });
    if (res.reason === 'premises_blocked') showToast(S.premisesBlocked, { kind: 'warning' });
    return;
  }
  showToast(fill(S.bought, { name: entry.name }), { kind: 'success' });
  openPanel('business', entry.id);
}

function refreshBuy(o) {
  const check = checkBusinessPurchase(r.id);
  const entry = getCatalogEntry(r.id);
  const plotId = entry.location.plotId;
  const owned = o.state === 'owned';
  let key = owned ? 'owned' : o.state;
  if (!owned && !check.ok && check.reason === 'not_playable' && o.state !== 'coming_soon') key = 'not_playable';
  setText(r.availability, fill(S.availability[key] || '', { short: formatMoney(check.shortfall || 0) }));
  setText(r.buy.price, formatMoney(check.price || 0));
  setText(r.buy.startup, formatMoney(startupCost(entry, TOWNSHIP_WORLD.plots.find(p => p.id === plotId), plotStatus(plotId))));
  const after = G.money - (check.price || 0);
  setText(r.buy.after, owned ? '—' : formatMoney(after));
  r.buy.after.classList.toggle('neg', !owned && after < 0);
  const warn = !owned && check.ok ? workingCapitalWarning(entry, check.price) : '';
  setText(r.capitalWarn, warn);
  r.capitalWarn.hidden = !warn;
  r.buyBtn.hidden = owned;
  r.buyBtn.disabled = !check.ok;
  r.buyBtn.setLabel(fill(S.buyButton, { price: formatMoney(check.price || 0) }));
  r.manageBtn.hidden = !owned;
}

function mount(view) {
  r = { view, id: null };
}

function show(id) {
  const entry = getCatalogEntry(id);
  if (!r || !entry) return;
  if (r.id !== id) {
    r.id = id;
    build(r.view, entry);
  }
}

function refresh() {
  if (!r?.id) return;
  const o = getOpportunities().find(x => x.entry.id === r.id);
  if (!o) return;
  r.chip.setTone(STATE_TONE[o.state]);
  setText(r.chip, B.states[o.state]);
  refreshBuy(o);
  setText(r.statusNote, S.comingSoonText);
  r.statusNote.hidden = o.state !== 'coming_soon';
  if (r.missing) r.missing.hidden = o.state !== 'coming_soon';
  if (r.plot) {
    const st = plotStatus(r.plot.id);
    setText(r.plotChip, W.status[st] || st);
    r.plotChip.setTone(st === 'locked' ? 'locked' : 'good');
  }
  const items = o.requirements.items;
  const sig = items.map(i => `${i.type}:${i.met}:${i.have}`).join('|');
  if (sig !== r.reqSig) {
    r.reqSig = sig;
    r.reqRoot.replaceChildren(items.length
      ? pairs(items.map(i => [requirementLabel(i), requirementValue(i)])).root
      : el('div', 'mi-note', S.noRequirements));
  }
}

export const opportunityPanel = {
  id: 'opportunity',
  nav: 'businesses',
  title: S.title,
  subtitle: () => getCatalogEntry(r?.id)?.name || '',
  icon: () => GAME_UI.nav.find(n => n.id === 'businesses').icon,
  mount,
  show,
  refresh,
};
