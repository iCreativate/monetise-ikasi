// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Businesses panel
// ═══════════════════════════════════════════════════════════════
// The running spaza (live ledger numbers) and every business in the
// catalogue, in the approved order, with its real unlock progress.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { TOWNSHIP_WORLD } from '../../world-config.js';
import { getDashboard, formatCents } from '../../business.js';
import { getOpportunities } from '../../empire.js';
import { formatMoney } from '../../format.js';
import {
  el, button, card, chip, section, statGrid, keyValueList, setText, fill,
} from '../ui-kit.js';
import { businessArt, requirementLabel, STATE_TONE } from './opportunity.js';
import { openPanel } from '../sheet.js';
import { focusTiles } from './focus.js';

const S = GAME_UI.strings.businesses;
const A = GAME_UI.art;

let r = null;

function signedMoney(node, cents) {
  setText(node, formatCents(cents));
  node.classList.toggle('neg', cents < 0);
  node.classList.toggle('pos', cents > 0);
}

function mount(view) {
  r = {};
  const hero = card({ art: A.shopfront, title: '', sub: '', cls: 'mi-hero' });
  r.heroTitle = hero.title;
  r.heroSub = hero.sub;
  r.openTag = chip(S.open, 'good');
  hero.tail.append(r.openTag);
  view.append(hero.root);

  const stats = statGrid([
    ['cash', S.cash, A.cashStack],
    ['stock', S.stockValue, A.chest],
    ['rep', S.reputation, A.medal],
    ['staff', S.staff, A.staff],
  ]);
  r.stats = stats.refs;
  view.append(stats.root);

  const alertRow = el('div', 'mi-alert-row');
  r.lowText = el('span', 'mi-alert-text');
  const manage = button(S.manageStock, { variant: 'orange', small: true, onClick: () => openPanel('inventory') });
  const viewShop = button(S.viewShop, {
    variant: 'cream', small: true,
    onClick: () => focusTiles(TOWNSHIP_WORLD.plots.find(p => p.kind === 'spaza')),
  });
  alertRow.append(r.lowText, manage, viewShop);
  r.alertRow = alertRow;
  view.append(alertRow);

  r.debtRow = el('div', 'mi-alert-row warn');
  r.debtText = el('span', 'mi-alert-text');
  r.debtRow.append(r.debtText);
  view.append(r.debtRow);

  view.append(section(S.today));
  const today = keyValueList([
    ['revenue', S.revenue], ['cogs', S.cogs], ['gross', S.gross],
    ['expenses', S.expenses], ['net', S.net], ['sales', S.sales], ['lost', S.walkouts],
  ]);
  r.today = today.refs;
  view.append(today.root);

  view.append(section(S.yesterday));
  r.noYesterday = el('div', 'mi-note', S.noYesterday);
  const y = keyValueList([['revenue', S.revenue], ['expenses', S.expenses], ['net', S.net], ['sales', S.sales]]);
  r.y = y.refs;
  r.yList = y.root;
  view.append(r.noYesterday, y.root);

  view.append(section(S.expansion), el('div', 'mi-note', S.expansionIntro));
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

function refresh() {
  const d = getDashboard();
  if (!r || !d) return;
  setText(r.heroTitle, d.def.name);
  setText(r.heroSub, fill(S.dayStatus, { day: G.day }));
  setText(r.stats.cash, formatMoney(G.money));
  setText(r.stats.stock, formatCents(d.inventoryCents));
  setText(r.stats.rep, Math.round(G.reputation));
  setText(r.stats.staff, G.agents.filter(a => a.roleKey !== 'ceo').length);

  const low = d.lowStock.length;
  setText(r.lowText, low ? fill(S.lowStock, { n: low }) : S.allStocked);
  r.alertRow.classList.toggle('warn', low > 0);
  r.debtRow.hidden = !(G.debt > 0);
  if (G.debt > 0) {
    setText(r.debtText, fill(S.debtLine, { debt: formatMoney(G.debt), rate: Math.round(G.loanInterestRate * 100) }));
  }

  const t = d.today;
  setText(r.today.revenue, formatCents(t.revenueCents));
  setText(r.today.cogs, formatCents(t.cogsCents));
  signedMoney(r.today.gross, t.grossCents);
  setText(r.today.expenses, formatCents(t.expensesCents));
  signedMoney(r.today.net, t.netCents);
  setText(r.today.sales, t.sales);
  setText(r.today.lost, t.lostSales);

  const yd = d.yesterday;
  r.noYesterday.hidden = !!yd;
  r.yList.hidden = !yd;
  if (yd) {
    setText(r.y.revenue, formatCents(yd.revenueCents));
    setText(r.y.expenses, formatCents(yd.expensesCents));
    signedMoney(r.y.net, yd.netCents);
    setText(r.y.sales, yd.sales);
  }

  const opps = getOpportunities();
  for (const row of r.opps) {
    const o = opps.find(x => x.entry.id === row.id);
    row.tag.setTone(STATE_TONE[o.state]);
    setText(row.tag, S.states[o.state]);
    const unmet = o.requirements.items.filter(i => !i.met);
    setText(row.c.sub, o.state === 'owned' ? S.ownedLine
      : unmet.length ? fill(S.needsLine, { list: unmet.map(requirementLabel).join(', ') })
        : S.allMetLine);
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
