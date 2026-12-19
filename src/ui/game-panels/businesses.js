// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Businesses panel (portfolio and marketplace)
// ═══════════════════════════════════════════════════════════════
// The getting-started guide until the first sale, every business the
// player owns with its status and figures, and the marketplace: every
// business in the catalogue, in the approved order, with its price and
// whether it can be bought now.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { formatCents } from '../../business.js';
import { getOpportunities, getPortfolio, plotDef, plotStatus } from '../../empire.js';
import { purchasePrice, startupCost } from '../../business-registry.js';
import { formatMoney } from '../../format.js';
import {
  el, button, card, chip, section, statGrid, setText, fill,
} from '../ui-kit.js';
import { businessArt, requirementLabel, STATE_TONE, STATUS_TONE } from './opportunity.js';
import { openPanel } from '../sheet.js';

const S = GAME_UI.strings.businesses;
const O = GAME_UI.strings.onboarding;
const A = GAME_UI.art;
const GUIDE_STEPS = ['buy', 'equip', 'stock', 'hire', 'open', 'sale'];

let r = null;

// Progress through the first business, from the first owned one.
function guideState() {
  const first = getPortfolio()[0];
  const steps = first?.setup?.steps || [];
  const all = (type) => steps.some(s => s.type === type) && steps.filter(s => s.type === type).every(s => s.done);
  const opened = first?.record.openedDay != null;
  return {
    first,
    done: {
      buy: !!first,
      equip: opened || all('equipment'),
      stock: opened || all('stock'),
      hire: opened || all('staff'),
      open: opened,
      sale: (G.business?.lifetime.sales || 0) > 0,
    },
  };
}

function mount(view) {
  r = { view, owned: new Map(), sig: '' };

  r.guide = el('div', 'mi-guide');
  r.guideIntro = el('div', 'mi-note');
  r.guideList = el('ul', 'mi-guide-steps');
  r.guideRows = {};
  for (const id of GUIDE_STEPS) {
    const li = el('li', '', O.steps[id]);
    r.guideRows[id] = li;
    r.guideList.append(li);
  }
  r.guideBtn = button(O.next, {
    variant: 'orange', small: true,
    onClick: () => { const g = guideState(); if (g.first) openPanel('business', g.first.id, { push: true }); },
  });
  r.guide.append(section(O.title), r.guideIntro, r.guideList, r.guideBtn);
  view.append(r.guide);

  const stats = statGrid([
    ['cash', S.cash, A.cashStack],
    ['owned', S.owned, A.shopfront],
    ['open', S.operating, A.medal],
    ['staff', S.staff, A.staff],
  ]);
  r.stats = stats.refs;
  view.append(stats.root);

  r.debtRow = el('div', 'mi-alert-row warn');
  r.debtText = el('span', 'mi-alert-text');
  r.debtRow.append(r.debtText);
  view.append(r.debtRow);

  view.append(section(S.portfolio));
  r.none = el('div', 'mi-note', S.noBusinesses);
  r.ownedRoot = el('div');
  view.append(r.none, r.ownedRoot);

  view.append(section(S.marketplace), el('div', 'mi-note', S.marketplaceIntro));
  r.opps = [];
  for (const o of getOpportunities()) {
    const c = card({ art: businessArt(o.entry), title: o.entry.name, cls: 'mi-site' });
    const tag = chip('', 'locked');
    const details = button(S.details, {
      variant: 'cream', small: true,
      onClick: () => openPanel('opportunity', o.entry.id, { push: true }),
    });
    c.tail.append(tag, details);
    view.append(c.root);
    r.opps.push({ id: o.entry.id, c, tag });
  }
}

function ownedCard(row) {
  const c = card({ art: businessArt(row.entry), title: row.entry.name, cls: 'mi-site' });
  const tag = chip('', 'neutral');
  c.tail.append(tag, button(S.manage, {
    variant: 'orange', small: true,
    onClick: () => openPanel('business', row.id, { push: true }),
  }));
  return { c, tag };
}

function refreshGuide() {
  const g = guideState();
  r.guide.hidden = g.done.sale;
  if (g.done.sale) return;
  setText(r.guideIntro, fill(O.intro, { cash: formatMoney(G.money) }));
  const next = GUIDE_STEPS.find(id => !g.done[id]);
  for (const id of GUIDE_STEPS) {
    r.guideRows[id].className = g.done[id] ? 'done' : id === next ? 'next' : '';
  }
  r.guideBtn.hidden = !g.first || g.done.open;
}

function refresh() {
  if (!r) return;
  refreshGuide();
  const rows = getPortfolio();
  setText(r.stats.cash, formatMoney(G.money));
  setText(r.stats.owned, rows.length);
  setText(r.stats.open, rows.filter(x => x.status === 'operational').length);
  setText(r.stats.staff, G.agents.filter(a => a.roleKey !== 'ceo').length);

  r.debtRow.hidden = !(G.debt > 0);
  if (G.debt > 0) {
    setText(r.debtText, fill(S.debtLine, { debt: formatMoney(G.debt), rate: Math.round(G.loanInterestRate * 100) }));
  }

  r.none.hidden = rows.length > 0;
  const sig = rows.map(x => x.id).join('|');
  if (sig !== r.sig) {
    r.sig = sig;
    r.owned.clear();
    r.ownedRoot.replaceChildren();
    for (const row of rows) {
      const o = ownedCard(row);
      r.owned.set(row.id, o);
      r.ownedRoot.append(o.c.root);
    }
  }
  for (const row of rows) {
    const o = r.owned.get(row.id);
    o.tag.setTone(STATUS_TONE[row.status]);
    setText(o.tag, S.status[row.status]);
    const trading = row.status === 'operational' || row.status === 'closed';
    setText(o.c.sub, trading
      ? fill(S.portfolioLine, { revenue: formatCents(row.revenueCents), net: formatCents(row.netCents) })
      : fill(S.setupLine, { done: row.setup.done, total: row.setup.total }));
  }

  const opps = getOpportunities();
  for (const row of r.opps) {
    const o = opps.find(x => x.entry.id === row.id);
    row.tag.setTone(STATE_TONE[o.state]);
    setText(row.tag, S.states[o.state]);
    const plotId = o.entry.location.plotId;
    const price = purchasePrice(plotDef(plotId), plotStatus(plotId));
    const unmet = o.requirements.items.filter(i => !i.met);
    let line;
    if (o.state === 'owned') line = S.ownedLine;
    else if (o.state === 'locked' && unmet.length) line = fill(S.lockedLine, { list: unmet.map(requirementLabel).join(', ') });
    else if (o.state === 'coming_soon') line = fill(S.comingSoonLine, { price: formatMoney(price) });
    else if (o.state === 'cant_afford') line = fill(S.shortLine, { price: formatMoney(price), short: formatMoney(price - G.money) });
    else line = fill(S.priceLine, { price: formatMoney(price), startup: formatMoney(startupCost(o.entry, plotDef(plotId), plotStatus(plotId))) });
    setText(row.c.sub, line);
  }
}

export const businessesPanel = {
  id: 'businesses',
  title: S.title,
  subtitle: S.subtitle,
  icon: GAME_UI.nav.find(n => n.id === 'businesses').icon,
  mount,
  refresh,
};
