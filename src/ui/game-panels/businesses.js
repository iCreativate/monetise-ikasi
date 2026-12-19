// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Businesses panel
// ═══════════════════════════════════════════════════════════════
// The running spaza (live ledger numbers) and the township sites that
// later businesses will use, with their real unlock progress.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { TOWNSHIP_WORLD } from '../../world-config.js';
import { getDashboard, formatCents } from '../../business.js';
import { getPlotStatus } from '../../world.js';
import { formatMoney } from '../../format.js';
import {
  el, button, card, chip, section, statGrid, keyValueList, progressBar, setText, fill,
} from '../ui-kit.js';
import { openPanel } from '../sheet.js';
import { focusTiles } from './focus.js';

const S = GAME_UI.strings.businesses;
const A = GAME_UI.art;
const PLOT_TITLES = GAME_UI.strings.build.plotKinds;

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

  view.append(section(S.expansion));
  r.sites = [];
  for (const plot of TOWNSHIP_WORLD.plots) {
    if (plot.kind === 'spaza') continue;
    const c = card({ art: GAME_UI.plotArt[plot.kind], title: PLOT_TITLES[plot.kind] || plot.id, cls: 'mi-site' });
    const tag = chip('', 'locked');
    const bar = plot.unlock ? progressBar('gold', 'mi-bar-sm') : null;
    if (bar) c.body.append(bar.root);
    const view0 = button(S.viewSite, { variant: 'cream', small: true, onClick: () => focusTiles(plot) });
    c.tail.append(tag, view0);
    view.append(c.root);
    r.sites.push({ plot, c, tag, bar });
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

  for (const s of r.sites) {
    const status = getPlotStatus(s.plot.id);
    const need = s.plot.unlock?.totalRevenue;
    if (status === 'locked') {
      s.tag.setTone('locked');
      setText(s.tag, S.locked);
      setText(s.c.sub, fill(S.unlockAt, { need: formatMoney(need || 0) }));
    } else {
      s.tag.setTone('good');
      setText(s.tag, S.available);
      setText(s.c.sub, s.plot.kind === 'vacant' ? S.vacantNote : S.unlockedNote);
    }
    if (s.bar) {
      s.bar.root.hidden = status !== 'locked';
      s.bar.set(G.totalRevenue / need, `${formatMoney(Math.min(G.totalRevenue, need))} / ${formatMoney(need)}`);
    }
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
