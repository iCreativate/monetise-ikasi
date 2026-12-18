// ═══════════════════════════════════════════════════════════════
// Business dashboard — takings, stock list, ordering, restocking
// ═══════════════════════════════════════════════════════════════
// Rows are built once and updated in place: replacing buttons on the
// periodic refresh would swallow taps that land between frames.

import {
  getDashboard, getBusinessDef, orderProduct, restockShelvesNow, formatCents,
} from '../business.js';
import { toCents, marginPercent } from '../inventory.js';
import { sfxClick } from '../sfx.js';

let panel = null;
let refs = null;
let builtFor = null;

function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

function demandLabel(d, labels) {
  return d >= 0.6 ? labels.high : d >= 0.35 ? labels.medium : labels.low;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function statRow(parent, label) {
  const row = el('div', 'bp-stat');
  row.append(el('span', null, label));
  const v = el('span');
  row.append(v);
  parent.append(row);
  return v;
}

function build(def) {
  const s = def.strings.dashboard;
  panel = document.getElementById('business-panel');
  if (!panel) {
    panel = el('div');
    panel.id = 'business-panel';
    document.body.append(panel);
  }
  panel.replaceChildren();

  const head = el('div', 'bp-head');
  head.append(el('div', 'bp-title', def.strings.panelTitle));
  const restock = el('button', 'bp-restock', s.restock);
  restock.addEventListener('click', () => { sfxClick(); restockShelvesNow(); refreshBusinessPanel(); });
  const close = el('button', 'bp-close', '✕');
  close.setAttribute('aria-label', 'Close');
  close.addEventListener('click', () => toggleBusinessPanel(false));
  head.append(restock, close);

  const scroll = el('div', 'bp-scroll');
  const stats = el('div', 'bp-stats');
  const r = {};
  r.cash = statRow(stats, s.cash);
  r.inventory = statRow(stats, s.inventory);
  scroll.append(stats);

  scroll.append(el('div', 'bp-section', s.today));
  const today = el('div', 'bp-stats one');
  r.revenue = statRow(today, s.revenue);
  r.cogs = statRow(today, s.cogs);
  r.gross = statRow(today, s.gross);
  r.expenses = statRow(today, s.expenses);
  r.net = statRow(today, s.net);
  r.bought = statRow(today, s.stockBought);
  r.sales = statRow(today, s.sales);
  r.lost = statRow(today, s.lost);
  scroll.append(today, el('div', 'bp-note', s.expensesNote));

  r.yHead = el('div', 'bp-section', s.yesterday);
  r.yStats = el('div', 'bp-stats one');
  r.yRevenue = statRow(r.yStats, s.revenue);
  r.yCogs = statRow(r.yStats, s.cogs);
  r.yExpenses = statRow(r.yStats, s.expenses);
  r.yNet = statRow(r.yStats, s.net);
  scroll.append(r.yHead, r.yStats);

  scroll.append(el('div', 'bp-section', s.lowStock));
  r.low = el('div', 'bp-low');
  scroll.append(r.low);

  scroll.append(el('div', 'bp-section', s.products));
  r.rows = {};
  for (const p of def.products) {
    const row = el('div', 'bp-row');
    const name = el('div', 'bp-name', p.name);
    const stock = el('div', 'bp-sub');
    const prices = el('div', 'bp-sub', fill(s.priceLine, {
      cost: formatCents(toCents(p.wholesale)),
      price: formatCents(toCents(p.price)),
      margin: marginPercent(p).toFixed(0),
      demand: demandLabel(p.demand, s.demand),
    }));
    const order = el('button', 'bp-order');
    order.addEventListener('click', () => {
      const qty = Number(order.dataset.qty);
      if (!qty) return;
      sfxClick();
      orderProduct(p.id, qty);
      refreshBusinessPanel();
    });
    row.append(el('div', 'bp-icon', p.icon), name, order, stock, prices);
    scroll.append(row);
    r.rows[p.id] = { row, stock, order };
  }

  panel.append(head, scroll);
  refs = r;
  builtFor = def.id;
}

function signed(v, cents) {
  v.textContent = formatCents(cents);
  v.className = cents < 0 ? 'neg' : cents > 0 ? 'pos' : '';
}

export function refreshBusinessPanel() {
  if (!panel || !panel.classList.contains('visible')) return;
  const d = getDashboard();
  if (!d) return;
  const s = d.def.strings.dashboard;
  const r = refs;

  r.cash.textContent = formatCents(d.cashCents);
  r.inventory.textContent = formatCents(d.inventoryCents);
  r.revenue.textContent = formatCents(d.today.revenueCents);
  r.cogs.textContent = formatCents(d.today.cogsCents);
  signed(r.gross, d.today.grossCents);
  r.expenses.textContent = formatCents(d.today.expensesCents);
  signed(r.net, d.today.netCents);
  r.bought.textContent = formatCents(d.today.purchasesCents);
  r.sales.textContent = `${d.today.sales} (${d.today.unitsSold} items)`;
  r.lost.textContent = String(d.today.lostSales);

  const y = d.yesterday;
  r.yHead.style.display = r.yStats.style.display = y ? '' : 'none';
  if (y) {
    r.yRevenue.textContent = formatCents(y.revenueCents);
    r.yCogs.textContent = formatCents(y.cogsCents);
    r.yExpenses.textContent = formatCents(y.expensesCents);
    signed(r.yNet, y.netCents);
  }

  r.low.textContent = d.lowStock.length ? d.lowStock.map(p => `${p.icon} ${p.name}`).join(' · ') : s.allStocked;

  for (const item of d.products) {
    const { def: p, state: st, status, suggested } = item;
    const ref = r.rows[p.id];
    ref.row.classList.toggle('low', status === 'low' || status === 'shelf_empty');
    ref.row.classList.toggle('out', status === 'out');
    ref.stock.textContent = fill(s.productLine, { shelf: st.shelf, shelfCap: p.shelfCap, store: st.store, storeCap: p.storeCap });
    const space = p.storeCap - st.store;
    ref.order.dataset.qty = String(suggested);
    ref.order.disabled = suggested <= 0;
    ref.order.innerHTML = suggested > 0
      ? fill(s.order, { qty: suggested, amount: formatCents(toCents(p.wholesale) * suggested) })
      : (space <= 0 ? s.full : s.cantAfford);
  }
}

export function toggleBusinessPanel(force) {
  const def = getBusinessDef();
  if (!def) return;
  if (builtFor !== def.id) build(def);
  const show = force ?? !panel.classList.contains('visible');
  panel.classList.toggle('visible', show);
  document.getElementById('shop-btn')?.classList.toggle('active', show);
  if (show) {
    document.getElementById('world-panel')?.classList.remove('visible');
    refreshBusinessPanel();
  }
}

// Replaces the office-game welcome text; strings come from the business config.
export function showBusinessBriefing(def) {
  const b = def.strings.briefing;
  const set = (id, html) => { const e = document.getElementById(id); if (e) e.innerHTML = html; };
  set('mission-desc', fill(b.desc, {
    cash: formatCents(toCents(def.startCash)),
    budget: formatCents(toCents(def.openingStockBudget)),
  }));
  set('mission-goal', b.goal);
  set('mission-steps', b.steps.map((s, i) => `<div>${i + 1}. ${s}</div>`).join(''));
  set('mission-tip', b.tip);
}

export function showBusinessButton() {
  const def = getBusinessDef();
  const btn = document.getElementById('shop-btn');
  if (!def || !btn) return;
  btn.textContent = def.strings.openButton;
  btn.style.display = '';
  if (!btn.dataset.bound) {
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => { sfxClick(); toggleBusinessPanel(); });
  }
}