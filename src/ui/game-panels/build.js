// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Build panel
// ═══════════════════════════════════════════════════════════════
// Land expansion (src/expansion.js) and facility upgrades (src/empire.js)
// are real. Plots show their price and the business planned for them; they
// go on sale only when that business can be opened, which no future
// business can yet.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { TOWNSHIP_WORLD } from '../../world-config.js';
import { getAllExpansions, isExpansionPurchased, isExpansionAvailable } from '../../floorplan.js';
import { buyExpansion } from '../../expansion.js';
import { getCatalogEntry, businessForPlot } from '../../business-registry.js';
import { checkUpgrade, buyUpgrade, checkPlotPurchase, buyPlot, plotStatus, ownedBusinessIds } from '../../empire.js';
import { formatMoney } from '../../format.js';
import { showToast } from '../toast.js';
import { sfxBuild, sfxError } from '../../sfx.js';
import { el, button, card, chip, section, setText, fill, confirmDialog } from '../ui-kit.js';
import { openPanel } from '../sheet.js';
import { focusTiles } from './focus.js';
import { confirmPurchase } from './decision-ui.js';

const S = GAME_UI.strings.build;
const A = GAME_UI.art;
const W = TOWNSHIP_WORLD.strings;

let r = null;

async function buy(exp) {
  const ok = await confirmDialog({
    title: S.confirmTitle,
    body: fill(S.confirmBody, { name: exp.name.toLowerCase(), amount: formatMoney(exp.cost), after: formatMoney(G.money - exp.cost) }),
    confirmLabel: fill(S.buy, { amount: formatMoney(exp.cost) }),
    tone: 'orange',
    art: A.construction,
  });
  if (!ok) return;
  const res = buyExpansion(exp);
  if (res.ok) {
    sfxBuild();
    showToast(fill(S.bought, { name: exp.name.toLowerCase(), amount: formatMoney(exp.cost) }), { kind: 'success' });
  } else {
    sfxError();
  }
  refresh();
}

async function buyFacility(businessId, u) {
  const D = GAME_UI.strings.decide;
  const upkeep = u.effects?.upkeepPerDay || 0;
  const ok = await confirmPurchase({
    title: fill(D.fitTitle, { item: u.title }),
    intro: fill(D.fitBody, { amount: formatMoney(u.cost), upkeep: formatMoney(upkeep) }),
    costRands: u.cost, upkeepPerDay: upkeep,
    confirmLabel: fill(S.buy, { amount: formatMoney(u.cost) }),
    art: A.upgrade,
  });
  if (!ok) return;
  const res = buyUpgrade(businessId, u.id);
  if (res.ok) {
    sfxBuild();
    showToast(fill(S.upgradeBought, { name: u.title, amount: formatMoney(u.cost) }), { kind: 'success' });
  } else {
    sfxError();
  }
  refresh();
}

async function purchasePlot(plot) {
  const ok = await confirmDialog({
    title: S.confirmTitle,
    body: fill(S.confirmBody, { name: (W.plotKinds[plot.kind]?.title || plot.id).toLowerCase(), amount: formatMoney(plot.price), after: formatMoney(G.money - plot.price) }),
    confirmLabel: fill(S.buy, { amount: formatMoney(plot.price) }),
    tone: 'orange',
    art: A.construction,
  });
  if (!ok) return;
  if (buyPlot(plot.id).ok) sfxBuild();
  else sfxError();
  refresh();
}

function mount(view) {
  r = { land: [], sites: [], upgrades: [] };
  view.append(section(S.land));
  const expansions = getAllExpansions();
  for (const exp of expansions) {
    const c = card({ art: A.construction, title: exp.name, sub: S.expansionText[exp.id] || fill(S.landSize, { w: exp.w, h: exp.h }) });
    const tag = chip(S.owned, 'good');
    const buyBtn = button('', { variant: 'orange', small: true, onClick: () => buy(exp) });
    const look = button(S.viewOnMap, { variant: 'cream', small: true, onClick: () => focusTiles(exp, false) });
    c.tail.append(tag, buyBtn, look);
    view.append(c.root);
    r.land.push({ exp, tag, buyBtn });
  }
  if (!expansions.length) view.append(el('div', 'mi-note', S.noLand));

  view.append(section(S.upgrades));
  r.upgradeRoot = el('div');
  view.append(r.upgradeRoot, el('div', 'mi-note', S.upgradeArtNote));
  buildUpgrades();

  view.append(section(S.newBusinesses));
  for (const plot of TOWNSHIP_WORLD.plots) {
    if (plot.kind === 'spaza') continue;
    const planned = businessForPlot(plot.id);
    const sub = [fill(S.plotPrice, { amount: formatMoney(plot.price || 0) })];
    if (planned) sub.push(fill(S.plotFor, { name: planned.name }));
    const c = card({ art: GAME_UI.plotArt[plot.kind], title: S.plotKinds[plot.kind] || plot.id, sub: sub.join(' · '), cls: 'mi-site' });
    const tag = chip('', 'locked');
    const buyBtn = button('', { variant: 'orange', small: true, onClick: () => purchasePlot(plot) });
    const look = button(S.viewOnMap, { variant: 'cream', small: true, onClick: () => focusTiles(plot) });
    c.tail.append(tag, buyBtn, look);
    view.append(c.root);
    r.sites.push({ plot, tag, buyBtn });
  }
  view.append(button(S.seeOpportunities, { variant: 'cream', onClick: () => openPanel('businesses') }));
}

// Upgrades belong to each owned business, so the list follows purchases.
function buildUpgrades() {
  const owned = ownedBusinessIds();
  r.upgradesFor = owned.join(',');
  r.upgrades = [];
  r.upgradeRoot.replaceChildren();
  if (!owned.length) {
    r.upgradeRoot.append(el('div', 'mi-note', S.noBusinessUpgrades));
    return;
  }
  for (const businessId of owned) {
    const entry = getCatalogEntry(businessId);
    if (!entry?.upgrades?.length) continue;
    if (owned.length > 1) r.upgradeRoot.append(el('div', 'mi-note', entry.name));
    for (const u of entry.upgrades) {
      const c = card({ art: A.upgrade, title: u.title, sub: u.text });
      const tag = chip(S.upgradeReasons.owned, 'good');
      const buyBtn = button('', { variant: 'orange', small: true, onClick: () => buyFacility(businessId, u) });
      c.tail.append(tag, buyBtn);
      r.upgradeRoot.append(c.root);
      r.upgrades.push({ businessId, u, tag, buyBtn });
    }
  }
}

function refresh() {
  if (!r) return;
  if (r.upgradesFor !== ownedBusinessIds().join(',')) buildUpgrades();
  for (const l of r.land) {
    const owned = isExpansionPurchased(l.exp.id);
    const available = isExpansionAvailable(l.exp);
    const afford = G.money >= l.exp.cost;
    l.tag.hidden = !owned;
    l.buyBtn.hidden = owned;
    if (!owned) {
      l.buyBtn.disabled = !available || !afford;
      const needs = l.exp.requires ? getAllExpansions().find(e => e.id === l.exp.requires) : null;
      l.buyBtn.setLabel(!available && needs
        ? fill(S.requires, { name: needs.name })
        : afford ? fill(S.buy, { amount: formatMoney(l.exp.cost) }) : fill(S.cantAfford, { amount: formatMoney(l.exp.cost) }));
    }
  }
  for (const x of r.upgrades) {
    const check = checkUpgrade(x.businessId, x.u.id);
    const owned = check.reason === 'owned';
    x.tag.hidden = !owned;
    x.buyBtn.hidden = owned;
    if (owned) continue;
    x.buyBtn.disabled = !check.ok;
    const needs = x.u.requires ? getCatalogEntry(x.businessId).upgrades.find(u => u.id === x.u.requires) : null;
    x.buyBtn.setLabel(check.ok
      ? fill(S.buy, { amount: formatMoney(x.u.cost) })
      : fill(S.upgradeReasons[check.reason] || check.reason, { name: needs?.title || '', amount: formatMoney(x.u.cost), level: x.u.minLevel || 1 }));
  }
  for (const s of r.sites) {
    const status = plotStatus(s.plot.id);
    const check = checkPlotPurchase(s.plot.id);
    s.tag.setTone(status === 'locked' ? 'locked' : status === 'owned' ? 'good' : 'info');
    setText(s.tag, W.status[status] || status);
    s.buyBtn.hidden = status === 'owned';
    s.buyBtn.disabled = !check.ok;
    s.buyBtn.setLabel(check.ok
      ? fill(S.buy, { amount: formatMoney(s.plot.price) })
      : fill(S.plotReasons[check.reason] || check.reason, {
        amount: formatMoney(s.plot.price || 0), need: formatMoney(s.plot.unlock?.totalRevenue || 0),
      }));
  }
}

export const buildPanel = {
  id: 'build',
  title: S.title,
  subtitle: S.subtitle,
  icon: GAME_UI.nav.find(n => n.id === 'build').icon,
  mount,
  refresh,
};
