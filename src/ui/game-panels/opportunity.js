// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Business opportunity sheet
// ═══════════════════════════════════════════════════════════════
// Everything the catalogue knows about one business: where it goes,
// what it costs to open and run, what it sells, who works there, who
// buys, its upgrade path, what is needed to unlock it and the state of
// its artwork. Read-only: future businesses are configuration only.

import { GAME_UI } from '../../ui-config.js';
import { TOWNSHIP_WORLD } from '../../world-config.js';
import { BUSINESSES } from '../../business-config.js';
import { MISSING_SYSTEM_TEXT } from '../../business-catalog.js';
import { getCatalogEntry, staffRoles, equipmentCost, plannedRunningCost } from '../../business-registry.js';
import { getOpportunities, plotStatus } from '../../empire.js';
import { formatMoney } from '../../format.js';
import { el, card, chip, section, keyValueList, button, setText, fill } from '../ui-kit.js';
import { focusTiles } from './focus.js';

const S = GAME_UI.strings.opportunity;
const B = GAME_UI.strings.businesses;
export const STATE_TONE = { owned: 'good', ready: 'good', locked: 'locked', coming_soon: 'info' };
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
  if (entry.status === 'playable') {
    view.append(el('div', 'mi-note', entry.purchase?.note || S.startNote));
  } else {
    const land = plot?.price || 0;
    const equip = equipmentCost(entry);
    view.append(pairs([
      [S.land, formatMoney(land)],
      ...entry.equipment.map(e => [e.name, formatMoney(e.cost)]),
      [S.total, formatMoney(land + equip)],
    ]).root);
  }

  view.append(section(S.running));
  const roles = staffRoles(entry, def);
  const wages = roles.reduce((sum, x) => sum + x.wagePerDay * x.slots, 0);
  if (def) {
    view.append(pairs([[S.wages, formatMoney(wages)]]).root, el('div', 'mi-note', S.liveCostsNote));
  } else {
    view.append(pairs([
      [S.wages, formatMoney(wages)],
      [S.utilities, formatMoney(entry.operating?.utilitiesPerDay || 0)],
      [S.total, formatMoney(plannedRunningCost(entry, def))],
    ]).root);
  }

  if (def) {
    view.append(section(S.products), el('div', 'mi-note', fill(S.spazaProducts, { n: def.products.length })));
  } else if (entry.products) {
    view.append(section(S.menu), pairs(entry.products.map(p => [p.name, formatMoney(p.price)])).root);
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
    x.slots > 1 ? `${x.title} × ${x.slots}` : x.title, fill(S.wagePerDay, { amount: formatMoney(x.wagePerDay) }),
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
  setText(r.statusNote, o.state === 'owned' ? S.ownedText : S.comingSoonText);
  r.statusNote.hidden = o.state !== 'owned' && o.state !== 'coming_soon';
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
