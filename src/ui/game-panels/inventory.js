// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Inventory and stock purchasing
// ═══════════════════════════════════════════════════════════════
// Two panels: the product list (shelf and storeroom levels) and the
// order view for one product. Both read and write the real ledger
// through business.js.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import {
  getDashboard, getBusinessDef, orderProduct, orderLimits, restockShelvesNow, isAutoRestockOn, setAutoRestock, suggestedOrder, formatCents,
} from '../../business.js';
import { toCents, marginPercent } from '../../inventory.js';
import { priceCents } from '../../pricing.js';
import { priceControl } from './price-control.js';
import { formatMoney } from '../../format.js';
import { showToast } from '../toast.js';
import { sfxMoney, sfxError } from '../../sfx.js';
import {
  el, icon, button, chip, statGrid, keyValueList, progressBar, stepper, toggleRow, setText, setClass, fill, confirmDialog,
} from '../ui-kit.js';
import { openPanel } from '../sheet.js';
import { stockEstimate } from '../../decisions.js';
import { stockLine, spoilLine } from './decision-ui.js';

const S = GAME_UI.strings.inventory;
const D = GAME_UI.strings.decide;
const A = GAME_UI.art;
const STATUS_TONE = { ok: 'good', low: 'warn', shelf_empty: 'warn', out: 'bad', unknown: 'neutral' };

function productArt(p) {
  return GAME_UI.productArt[p.id] || null;
}

function productIcon(p, cls) {
  const art = productArt(p);
  if (art) return icon(art, cls);
  return el('span', `${cls} mi-emoji`, p.icon);
}

function demandLabel(d) {
  return d >= 0.6 ? S.demandLevels.high : d >= 0.35 ? S.demandLevels.medium : S.demandLevels.low;
}

function needsConfirm(costCents) {
  const rands = costCents / 100;
  return rands >= GAME_UI.confirmOrderAboveRands || rands >= G.money * GAME_UI.confirmOrderCashShare;
}

// ─── Product list ──────────────────────────────────────────
let list = null;

async function orderAllLow() {
  const def = getBusinessDef();
  if (!def) return;
  const orders = getDashboard().lowStock
    .map(p => ({ p, qty: suggestedOrder(p.id) }))
    .filter(o => o.qty > 0);
  if (!orders.length) { showToast(S.nothingLow); return; }
  const totalCents = orders.reduce((s, o) => s + toCents(o.p.wholesale) * o.qty, 0);
  const ok = await confirmDialog({
    title: S.orderLowTitle,
    body: fill(S.orderLowBody, { n: orders.length, amount: formatCents(totalCents) }),
    confirmLabel: S.buy,
    tone: 'orange',
    art: A.truck,
  });
  if (!ok) return;
  let bought = 0, spent = 0;
  for (const o of orders) {
    const res = orderProduct(o.p.id, o.qty, { quiet: true });
    if (res.ok) { bought++; spent += res.costCents; }
  }
  if (bought) {
    sfxMoney();
    showToast(fill(S.orderLowDone, { n: bought, amount: formatCents(spent) }), { kind: 'success' });
  } else {
    sfxError();
  }
  refreshList();
}

function mountList(view) {
  list = { view, builtFor: undefined, rows: {} };
  buildList();
}

// Rebuilt when a business is bought: until then there is nothing to stock.
function buildList() {
  const view = list.view;
  const def = getBusinessDef();
  view.replaceChildren();
  list.builtFor = def?.id || null;
  list.rows = {};
  if (!def) {
    view.append(el('div', 'mi-note', S.noBusiness));
    return;
  }

  const stats = statGrid([
    ['cash', S.cash, A.cashStack],
    ['stock', S.stockValue, A.chest],
    ['low', S.lowCount, A.alert],
  ]);
  list.stats = stats.refs;

  const actions = el('div', 'mi-actions');
  actions.append(
    button(S.restock, { variant: 'blue', iconSrc: A.upgrade, onClick: () => { restockShelvesNow(); refreshList(); } }),
    list.orderLow = button(S.orderLow, { variant: 'orange', iconSrc: A.truck, onClick: orderAllLow }),
    button(GAME_UI.strings.procurement.open, { variant: 'cream', iconSrc: A.truck, onClick: () => openPanel('deliveries', G.business?.businessId, { push: true }) }),
    button(GAME_UI.strings.procurement.auto.open, { variant: 'cream', iconSrc: A.truck, onClick: () => openPanel('autostock', G.business?.businessId, { push: true }) }),
  );
  list.autoRestock = toggleRow(S.autoRestock, { get: isAutoRestockOn, set: (on) => { setAutoRestock(on); refreshList(); } });
  view.append(stats.root, actions, list.autoRestock.root);

  const grid = el('div', 'mi-products');
  for (const p of def.products) {
    const row = el('div', 'mi-product');
    row.tabIndex = 0;
    const art = el('div', 'mi-product-art');
    art.append(productIcon(p, 'mi-product-ico'));
    const body = el('div', 'mi-product-body');
    const top = el('div', 'mi-product-top');
    const status = chip('', 'good');
    top.append(el('span', 'mi-product-name', p.name), status);
    const shelf = progressBar('green', 'mi-bar-sm');
    const sub = el('div', 'mi-product-sub');
    const est = el('div', 'mi-product-sub');
    const spoil = el('div', 'mi-product-sub mi-note-warn');
    body.append(top, shelf.root, sub, est, spoil);
    const buy = button(S.buy, { variant: 'green', small: true, cls: 'mi-product-buy', onClick: (e) => { e.stopPropagation(); openPanel('order', p.id, { push: true }); } });
    row.append(art, body, buy);
    row.addEventListener('click', () => openPanel('order', p.id, { push: true }));
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter') openPanel('order', p.id, { push: true }); });
    grid.append(row);
    list.rows[p.id] = { row, status, shelf, sub, est, spoil, buy };
  }
  view.append(grid);
}

function refreshList() {
  if (!list) return;
  if (list.builtFor !== (getBusinessDef()?.id || null)) buildList();
  const d = getDashboard();
  if (!d) return;
  setText(list.stats.cash, formatMoney(G.money));
  setText(list.stats.stock, formatCents(d.inventoryCents));
  setText(list.stats.low, d.lowStock.length);
  list.orderLow.disabled = d.lowStock.length === 0;
  list.autoRestock?.sync();
  for (const item of d.products) {
    const p = item.def, st = item.state;
    const ref = list.rows[p.id];
    if (!ref) continue;
    ref.status.setTone(STATUS_TONE[item.status] || 'neutral');
    setText(ref.status, S.status[item.status] || '');
    ref.shelf.set(st.shelf / p.shelfCap, `${S.shelf} ${st.shelf}/${p.shelfCap}`);
    ref.shelf.tone(st.shelf === 0 ? 'red' : st.shelf / p.shelfCap < 0.34 ? 'orange' : 'green');
    const bk = item.books;
    setText(ref.sub, `${S.store} ${st.store}/${p.storeCap} · ${fill(S.price, { price: formatCents(bk.priceCents) })} · ${fill(S.perUnit, { profit: formatCents(bk.profitPerUnitCents) })} · ${fill(S.margin, { margin: bk.marginPct.toFixed(0) })} · ${fill(S.soldCount, { n: bk.soldUnits })}`);
    ref.sub.classList.toggle('mi-note-warn', bk.lossPerSale);
    setClass(ref.row, 'is-out', item.status === 'out');
    const o = stockEstimate(G.business.businessId, p.id);
    setText(ref.est, stockLine(o));
    ref.est.classList.toggle('mi-note-warn', o?.ratePerDay > 0 && o.daysLeft < 1);
    const spoil = spoilLine(o);
    ref.spoil.hidden = !spoil;
    setText(ref.spoil, spoil);
  }
}

export const inventoryPanel = {
  id: 'inventory',
  title: S.title,
  subtitle: S.subtitle,
  icon: GAME_UI.nav.find(n => n.id === 'inventory').icon,
  mount: mountList,
  refresh: refreshList,
};

// ─── Order view ────────────────────────────────────────────
let order = null;

function currentProduct() {
  const def = getBusinessDef();
  return def?.products.find(p => p.id === order?.productId) || null;
}

function mountOrder(view) {
  order = { productId: null };
  const hero = el('div', 'mi-order-hero');
  order.art = el('div', 'mi-order-art');
  const info = el('div', 'mi-order-info');
  order.name = el('div', 'mi-order-name');
  order.status = chip('', 'good');
  order.prices = el('div', 'mi-order-prices');
  info.append(order.name, order.status, order.prices);
  hero.append(order.art, info);
  order.price = priceControl();

  const facts = keyValueList([
    ['wholesale', S.wholesale], ['unitCost', S.unitCost], ['price', S.sellPrice], ['perUnit', S.profitPerUnit], ['margin', S.marginLabel],
    ['demand', S.demand], ['sold', S.unitsSold], ['revenue', S.productRevenue], ['gross', S.productGross], ['waste', S.productWaste],
    ['shelf', S.inShop], ['store', S.inStore], ['space', S.space],
  ]);
  order.facts = facts.refs;
  order.lossNote = el('div', 'mi-note mi-note-warn', S.lossNote);

  const qtyBox = el('div', 'mi-qty');
  const qtyHead = el('div', 'mi-qty-head');
  qtyHead.append(el('span', 'mi-qty-label', S.quantity));
  order.step = stepper({ min: 1, max: 1, value: 1, onChange: () => refreshOrder() });
  qtyHead.append(order.step.root);
  const quick = el('div', 'mi-qty-quick');
  order.usual = button('', { variant: 'cream', small: true, onClick: () => { order.step.setValue(currentProduct()?.reorderQty || 1); } });
  order.max = button('', { variant: 'cream', small: true, onClick: () => { order.step.setValue(order.limits.maxQty); } });
  quick.append(order.usual, order.max);
  const totals = keyValueList([['total', S.total], ['after', S.cashAfter]]);
  order.lasts = el('div', 'mi-note');
  order.spoil = el('div', 'mi-note');
  order.totals = totals.refs;
  order.reason = el('div', 'mi-note mi-note-warn');
  order.buy = button('', { variant: 'green', cls: 'mi-btn-wide', iconSrc: A.cashStack, onClick: buyNow });
  qtyBox.append(qtyHead, quick, totals.root, order.lasts, order.spoil, order.reason, order.buy);

  view.append(hero, order.price.root, order.lossNote, qtyBox, facts.root);
}

async function buyNow() {
  const p = currentProduct();
  if (!p) return;
  const qty = order.step.value;
  const costCents = toCents(p.wholesale) * qty;
  if (needsConfirm(costCents)) {
    const ok = await confirmDialog({
      title: S.confirmTitle,
      body: fill(S.confirmBody, {
        qty, name: p.name, amount: formatCents(costCents),
        after: formatCents(toCents(G.money) - costCents),
      }),
      confirmLabel: fill(S.buyButton, { qty, amount: formatCents(costCents) }),
      tone: 'green',
      art: productArt(p) || A.truck,
    });
    if (!ok) return;
  }
  const res = orderProduct(p.id, qty);
  if (res.ok) sfxMoney(); else sfxError();
  refreshOrder();
}

function showOrder(productId) {
  if (!order) return;
  const def = getBusinessDef();
  const p = def?.products.find(x => x.id === productId);
  if (!p) return;
  const changed = order.productId !== productId;
  order.productId = productId;
  if (changed) {
    order.art.replaceChildren(productIcon(p, 'mi-order-ico'));
    setText(order.name, p.name);
  }
  order.price.show(G.business?.businessId, def, p);
  const limits = orderLimits(productId);
  order.limits = limits;
  order.step.setRange(1, Math.max(1, limits.maxQty));
  order.step.setValue(Math.max(1, Math.min(p.reorderQty, limits.maxQty)), false);
}

function refreshOrder() {
  const p = currentProduct();
  const d = getDashboard();
  if (!p || !d) return;
  const item = d.products.find(x => x.def.id === p.id);
  const st = item.state;
  const limits = orderLimits(p.id);
  order.limits = limits;
  order.step.setRange(1, Math.max(1, limits.maxQty));

  order.status.setTone(STATUS_TONE[item.status] || 'neutral');
  setText(order.status, S.status[item.status] || '');
  const own = priceCents(p, G.business);
  setText(order.prices, `${fill(S.price, { price: formatCents(own) })} · ${fill(S.margin, { margin: marginPercent(p, G.business).toFixed(0) })}`);
  const bk = item.books;
  setText(order.facts.wholesale, formatMoney(p.wholesale, { cents: true }));
  setText(order.facts.unitCost, formatCents(bk.unitCostCents));
  setText(order.facts.price, formatCents(own));
  setText(order.facts.perUnit, formatCents(bk.profitPerUnitCents));
  order.facts.perUnit.classList.toggle('neg', bk.lossPerSale);
  setText(order.facts.margin, `${bk.marginPct.toFixed(0)}%`);
  setText(order.facts.sold, bk.soldUnits);
  setText(order.facts.revenue, formatCents(bk.revenueCents));
  setText(order.facts.gross, formatCents(bk.grossCents));
  setText(order.facts.waste, bk.wasteUnits ? `${bk.wasteUnits} · ${formatCents(bk.wasteCents)}` : '0');
  order.lossNote.hidden = !bk.lossPerSale;
  order.price.refresh();
  setText(order.facts.demand, demandLabel(p.demand));
  setText(order.facts.shelf, `${st.shelf} / ${p.shelfCap}`);
  setText(order.facts.store, `${st.store} / ${p.storeCap}`);
  setText(order.facts.space, limits.space);

  order.usual.setLabel(`${S.reorder} (${p.reorderQty})`);
  order.usual.disabled = limits.maxQty < 1 || order.step.value === Math.min(p.reorderQty, limits.maxQty);
  order.max.setLabel(`${S.max} (${limits.maxQty})`);
  order.max.disabled = limits.maxQty < 1 || order.step.value === limits.maxQty;

  const qty = order.step.value;
  const costCents = limits.unitCents * qty;
  setText(order.totals.total, formatCents(costCents));
  const afterCents = toCents(G.money) - costCents;
  setText(order.totals.after, formatCents(afterCents));
  order.totals.after.classList.toggle('neg', afterCents < 0);
  const o = stockEstimate(G.business.businessId, p.id, qty);
  setText(order.lasts, o?.ratePerDay > 0 ? fill(D.orderLasts, { days: Math.round(o.daysLeft) }) : D.stockNoRate);
  order.spoil.hidden = !(o?.perishable && o.ratePerDay > 0);
  setText(order.spoil, o?.spoilUnits > 0 ? fill(D.orderSpoil, { n: o.spoilUnits }) : D.orderNoSpoil);
  order.spoil.classList.toggle('mi-note-warn', o?.spoilUnits > 0);

  const blocked = limits.maxQty < 1 || qty > limits.maxQty;
  const reason = limits.space < 1 ? S.full : blocked ? S.cantAfford : '';
  setText(order.reason, reason);
  order.reason.hidden = !reason;
  order.buy.disabled = blocked;
  order.buy.setLabel(blocked && limits.space < 1 ? S.full : fill(S.buyButton, { qty, amount: formatCents(costCents) }));
}

export const orderPanel = {
  id: 'order',
  nav: 'inventory',
  title: S.orderTitle,
  subtitle: () => currentProduct()?.name || '',
  icon: () => A.truck,
  mount: mountOrder,
  show: showOrder,
  refresh: refreshOrder,
};
