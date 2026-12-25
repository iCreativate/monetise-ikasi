// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Kitchen of a food business, or a service business's services
// ═══════════════════════════════════════════════════════════════
// The menu (what can be made now, and what equipment or ingredients are
// missing), the orders in the kitchen, and the ingredient storeroom with
// ordering. Reads and writes the real ledger through food.js.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { getCatalogEntry } from '../../business-registry.js';
import {
  getFoodDashboard, orderIngredients, restockLowIngredients, ingredientLimits,
} from '../../food.js';
import { toCents, fromCents } from '../../inventory.js';
import { priceCents } from '../../pricing.js';
import { foodLedger, foodDef } from '../../food.js';
import { priceControl } from './price-control.js';
import { stockEstimate } from '../../decisions.js';
import { stockLine, spoilLine } from './decision-ui.js';
import { formatMoney } from '../../format.js';
import { showToast } from '../toast.js';
import { sfxMoney, sfxError } from '../../sfx.js';
import {
  el, button, chip, statGrid, keyValueList, progressBar, section, setText, setClass, fill, confirmDialog,
} from '../ui-kit.js';
import { openPanel } from '../sheet.js';

// The kitchen's copy, or the service copy for a service business (the barber).
const KITCHEN = GAME_UI.strings.kitchen;
let S = KITCHEN;
const copyFor = (id) => (getCatalogEntry(id)?.model === 'service' ? GAME_UI.strings.services : KITCHEN);
const A = GAME_UI.art;
const TONE = { ok: 'good', low: 'warn', out: 'bad', unknown: 'neutral' };

const money = (cents) => formatMoney(fromCents(cents), { cents: true });

let k = null;

function needsConfirm(costCents) {
  const rands = costCents / 100;
  return rands >= GAME_UI.confirmOrderAboveRands || rands >= G.money * GAME_UI.confirmOrderCashShare;
}

async function orderLow() {
  const d = getFoodDashboard(k.id);
  if (!d) return;
  const orders = d.ingredients.filter(i => d.low.includes(i.def.id) && i.suggested > 0);
  if (!orders.length) { showToast(S.nothingLow); return; }
  const totalCents = orders.reduce((t, i) => t + toCents(i.def.unitCost) * i.suggested, 0);
  const ok = await confirmDialog({
    title: S.orderLowTitle,
    body: fill(S.orderLowBody, { n: orders.length, amount: money(totalCents) }),
    confirmLabel: fill(S.confirm, { amount: money(totalCents) }),
    tone: 'orange',
    art: A.truck,
  });
  if (!ok) return;
  const r = restockLowIngredients(k.id);
  if (r.ok) {
    sfxMoney();
    showToast(fill(S.orderLowDone, { n: r.count, amount: money(r.costCents) }), { kind: 'success' });
  } else {
    sfxError();
  }
  refresh();
}

async function buyIngredient(g, qty) {
  if (qty < 1) return;
  const costCents = toCents(g.unitCost) * qty;
  if (needsConfirm(costCents)) {
    const ok = await confirmDialog({
      title: S.confirmTitle,
      body: fill(S.confirmBody, { qty, name: g.name, amount: money(costCents), after: money(toCents(G.money) - costCents) }),
      confirmLabel: fill(S.confirm, { amount: money(costCents) }),
      tone: 'green',
      art: A.truck,
    });
    if (!ok) return;
  }
  const r = orderIngredients(k.id, g.id, qty);
  if (r.ok) sfxMoney(); else sfxError();
  refresh();
}

function build() {
  const view = k.view;
  S = copyFor(k.id);
  view.replaceChildren();
  k.items = {};
  k.ings = {};
  const d = getFoodDashboard(k.id);
  k.builtFor = d ? k.id : null;
  if (!d) {
    view.append(el('div', 'mi-note', S.noBusiness));
    return;
  }

  const stats = statGrid([
    ['cash', S.cash, A.cashStack],
    ['stock', S.stockValue, A.chest],
    ['low', S.lowCount, A.alert],
  ]);
  k.stats = stats.refs;
  const actions = el('div', 'mi-actions');
  k.orderLow = button(S.orderLow, { variant: 'orange', iconSrc: A.truck, onClick: orderLow });
  actions.append(k.orderLow,
    button(GAME_UI.strings.procurement.open, { variant: 'cream', iconSrc: A.truck, onClick: () => openPanel('deliveries', k.id, { push: true }) }));
  view.append(stats.root, actions);

  view.append(section(S.now));
  k.cookNote = el('div', 'mi-note');
  k.queue = el('div', 'mi-note');
  view.append(k.cookNote, k.queue);

  view.append(section(S.menu), el('div', 'mi-note', S.menuIntro));
  const menu = el('div', 'mi-products');
  for (const m of d.menu) {
    const row = el('div', 'mi-product');
    const body = el('div', 'mi-product-body');
    const top = el('div', 'mi-product-top');
    const status = chip('', 'good');
    top.append(el('span', 'mi-product-name', m.item.name), status);
    const sub = el('div', 'mi-product-sub');
    const price = priceControl({ compact: true });
    price.show(k.id, foodDef(k.id), m.item);
    body.append(top, sub, price.root);
    row.append(body);
    menu.append(row);
    k.items[m.item.id] = { row, status, sub, price };
  }
  view.append(menu);

  view.append(section(S.ingredients));
  const grid = el('div', 'mi-products');
  for (const i of d.ingredients) {
    const g = i.def;
    const row = el('div', 'mi-product');
    const body = el('div', 'mi-product-body');
    const top = el('div', 'mi-product-top');
    const status = chip('', 'good');
    top.append(el('span', 'mi-product-name', g.name), status);
    const bar = progressBar('green', 'mi-bar-sm');
    const sub = el('div', 'mi-product-sub');
    const est = el('div', 'mi-product-sub');
    const spoil = el('div', 'mi-product-sub mi-note-warn');
    body.append(top, bar.root, sub, est, spoil);
    const buy = button('', {
      variant: 'green', small: true, cls: 'mi-product-buy',
      onClick: () => buyIngredient(g, getFoodDashboard(k.id)?.ingredients.find(x => x.def.id === g.id)?.suggested || 0),
    });
    row.append(body, buy);
    grid.append(row);
    k.ings[g.id] = { row, status, bar, sub, est, spoil, buy };
  }
  view.append(grid);

  view.append(section(S.today));
  const today = keyValueList([['cooked', S.cooked], ['wasted', S.wasted], ['lost', S.lost]]);
  k.today = today.refs;
  view.append(today.root);
}

function mount(view) {
  k = { view, id: null, builtFor: undefined };
}

function show(id) {
  if (!k) return;
  k.id = id;
  build();
}

function refresh() {
  if (!k?.id) return;
  if (k.builtFor !== k.id) build();
  const d = getFoodDashboard(k.id);
  if (!d) return;
  setText(k.stats.cash, formatMoney(G.money));
  setText(k.stats.stock, money(d.stockCents));
  setText(k.stats.low, d.low.length);
  k.orderLow.disabled = d.low.length === 0;

  setText(k.cookNote, d.cooksOnShift ? fill(S.cooks, { n: d.cooksOnShift }) : S.noCook);
  k.cookNote.classList.toggle('mi-note-warn', !d.cooksOnShift);
  setText(k.queue, fill(S.queue, d.queue));

  for (const m of d.menu) {
    const ref = k.items[m.item.id];
    if (!ref) continue;
    const state = !m.onMenu ? 'needs' : m.portions > 0 ? 'on' : 'out';
    ref.status.setTone(state === 'on' ? 'good' : state === 'out' ? 'bad' : 'warn');
    setText(ref.status, S.itemStatus[state]);
    const entry = getCatalogEntry(k.id);
    const names = m.missingEquipment.map(id => entry?.equipment.find(e => e.id === id)?.name
      || entry?.upgrades?.find(u => u.id === id)?.title || id).join(', ');
    setText(ref.sub, m.onMenu
      ? fill(S.portions, { n: m.portions, price: money(priceCents(m.item, foodLedger(k.id))) })
      : fill(S.needs, { names }));
    setClass(ref.row, 'is-out', state !== 'on');
    ref.price.refresh();
  }

  for (const i of d.ingredients) {
    const ref = k.ings[i.def.id];
    if (!ref) continue;
    const g = i.def, st = i.state;
    ref.status.setTone(TONE[i.status] || 'neutral');
    setText(ref.status, S.ingStatus[i.status] || '');
    ref.bar.set(st.store / g.storeCap, `${st.store}/${g.storeCap}`);
    ref.bar.tone(st.store === 0 ? 'red' : i.status === 'low' ? 'orange' : 'green');
    setText(ref.sub, fill(S.store, { have: st.store, cap: g.storeCap, price: formatMoney(g.unitCost, { cents: true }) }));
    const limits = ingredientLimits(k.id, g.id);
    ref.buy.disabled = i.suggested < 1;
    ref.buy.setLabel(limits.space < 1 ? S.full : fill(S.buyQty, { qty: Math.max(1, i.suggested) }));
    setClass(ref.row, 'is-out', i.status === 'out');
    const o = stockEstimate(k.id, g.id);
    setText(ref.est, stockLine(o));
    ref.est.classList.toggle('mi-note-warn', o?.ratePerDay > 0 && o.daysLeft < 1);
    const spoilText = spoilLine(o);
    ref.spoil.hidden = !spoilText;
    setText(ref.spoil, spoilText);
  }

  setText(k.today.cooked, d.today.ordersCooked);
  setText(k.today.wasted, money(d.today.wasteCents));
  setText(k.today.lost, d.today.lostSales);
}

export const kitchenPanel = {
  id: 'kitchen',
  nav: 'businesses',
  title: (id) => copyFor(id).title,
  subtitle: () => getCatalogEntry(k?.id)?.name || '',
  icon: () => A.chest,
  mount,
  show,
  refresh,
};
