// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Deliveries: suppliers, auto-ordering and orders
// ═══════════════════════════════════════════════════════════════
// One business's procurement: each item's stock against its minimum and
// target, its supplier, the auto-order settings, ordering a delivery, the
// deliveries booked and the order history. Reads and writes the real
// state through procurement.js.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { getCatalogEntry } from '../../business-registry.js';
import { supplierDef, clockText } from '../../procurement-rules.js';
import {
  getProcurementView, setItemSetting, setSpendLimit, placeOrder, quoteOrder, cancelDelivery, etaText,
} from '../../procurement.js';
import { automationState } from '../../automation.js';
import { fromCents } from '../../inventory.js';
import { formatMoney } from '../../format.js';
import { showToast } from '../toast.js';
import { sfxMoney, sfxError } from '../../sfx.js';
import {
  el, button, chip, section, stepper, toggleRow, segmented, setText, setClass, fill, confirmDialog,
} from '../ui-kit.js';

const S = GAME_UI.strings.procurement;
const A = GAME_UI.art;
const money = cents => formatMoney(fromCents(cents), { cents: true });
const supplierName = id => supplierDef(id)?.name || id;
const LIMIT_STEP = 10000;

let d = null;

function itemStatus(item) {
  if (item.pending > 0) return ['on_order', 'neutral'];
  if (item.space < 1) return ['full', 'neutral'];
  if (item.held <= item.setting.min) return ['reorder', 'warn'];
  return ['ok', 'good'];
}

function orderQtyFor(item) {
  return item.orderQty > 0 ? item.orderQty : Math.min(item.reorderQty, item.space);
}

async function orderItem(itemId) {
  const item = getProcurementView(d.id).items.find(i => i.id === itemId);
  if (!item) return;
  const qty = orderQtyFor(item);
  const r = placeOrder(d.id, item.setting.supplier, [{ itemId, qty }]);
  if (r.ok) sfxMoney(); else sfxError();
  refresh();
}

async function cancel(order) {
  const ok = await confirmDialog({
    title: S.cancelTitle,
    body: fill(S.cancelBody, { supplier: supplierName(order.supplierId), amount: money(order.goodsCents + order.feeCents) }),
    confirmLabel: S.cancelConfirm,
    cancelLabel: S.keep,
    tone: 'orange',
    art: A.truck,
  });
  if (!ok) return;
  const r = cancelDelivery(order.id);
  if (r.ok) showToast(fill(S.cancelDone, { amount: money(r.refundCents) }), { kind: 'info' });
  else showToast(`❌ ${S.reasons[r.reason] || r.reason}`);
  refresh();
}

function build() {
  const view = d.view;
  view.replaceChildren();
  d.rows = {};
  const v = getProcurementView(d.id);
  d.builtFor = v.items.length ? d.id : null;
  if (!v.items.length) {
    view.append(el('div', 'mi-note', S.noBusiness));
    return;
  }

  d.clock = el('div', 'mi-note');
  d.auto = el('div', 'mi-note');
  view.append(d.clock, el('div', 'mi-note', S.windowsNote), d.auto);

  const limitRow = el('div', 'mi-row');
  limitRow.append(el('span', 'mi-row-label', S.limit));
  d.limit = stepper({
    min: 0, max: 100, value: Math.round(v.limitCents / LIMIT_STEP),
    format: n => money(n * LIMIT_STEP),
    onChange: n => { setSpendLimit(d.id, n * LIMIT_STEP); refresh(); },
  });
  limitRow.append(d.limit.root);
  d.spent = el('div', 'mi-note');
  view.append(limitRow, d.spent);

  view.append(section(S.booked));
  d.orders = el('div', 'mi-products');
  view.append(d.orders);

  view.append(section(S.stock));
  const grid = el('div', 'mi-products');
  for (const item of v.items) {
    const row = el('div', 'mi-product mi-delivery-item');
    const body = el('div', 'mi-product-body');
    const top = el('div', 'mi-product-top');
    const status = chip('', 'good');
    top.append(el('span', 'mi-product-name', item.icon ? `${item.icon} ${item.name}` : item.name), status);
    const have = el('div', 'mi-product-sub');
    const sup = el('div', 'mi-product-sub');
    const quote = el('div', 'mi-product-sub');
    const settings = el('div', 'mi-delivery-settings');
    settings.hidden = true;
    const set = (patch) => { setItemSetting(d.id, item.id, patch); refresh(); };
    const cur = () => getProcurementView(d.id).items.find(i => i.id === item.id)?.setting || item.setting;
    const auto = toggleRow(S.auto, { get: () => cur().auto, set: on => set({ auto: on }) });
    const minRow = el('div', 'mi-row');
    minRow.append(el('span', 'mi-row-label', S.min));
    const min = stepper({ min: 0, max: Math.max(0, item.cap - 1), value: item.setting.min, onChange: n => set({ min: n }) });
    minRow.append(min.root);
    const targetRow = el('div', 'mi-row');
    targetRow.append(el('span', 'mi-row-label', S.target));
    const target = stepper({ min: 1, max: item.cap, value: item.setting.target, onChange: n => set({ target: n }) });
    targetRow.append(target.root);
    settings.append(auto.root, minRow, targetRow);
    let supplierSeg = null;
    if (item.suppliers.length > 1) {
      settings.append(el('div', 'mi-row-label', S.supplier));
      supplierSeg = segmented(item.suppliers.map(id => [id, supplierName(id)]), { get: () => cur().supplier, set: id => set({ supplier: id }) });
      settings.append(supplierSeg.root);
    }
    settings.append(el('div', 'mi-row-label', S.priority));
    const prio = segmented(Object.entries(S.priorities), { get: () => cur().priority, set: p => set({ priority: p }) });
    settings.append(prio.root);

    const actions = el('div', 'mi-actions');
    const toggle = button(S.settings, { variant: 'cream', small: true, onClick: () => { settings.hidden = !settings.hidden; } });
    const order = button('', { variant: 'green', small: true, iconSrc: A.truck, onClick: () => orderItem(item.id) });
    actions.append(toggle, order);
    body.append(top, have, sup, quote, actions, settings);
    row.append(body);
    grid.append(row);
    d.rows[item.id] = { status, have, sup, quote, order, auto, min, target, supplierSeg, prio };
  }
  view.append(grid);

  view.append(section(S.history));
  d.history = el('div', 'mi-products');
  view.append(d.history);
}

function orderRow(o) {
  const row = el('div', 'mi-product mi-delivery-item');
  const body = el('div', 'mi-product-body');
  const top = el('div', 'mi-product-top');
  const tone = o.status === 'on_the_way' ? 'good' : 'neutral';
  top.append(el('span', 'mi-product-name', `${supplierDef(o.supplierId)?.icon || ''} ${supplierName(o.supplierId)}`), chip(S.status[o.status], tone));
  const total = o.goodsCents + o.feeCents;
  const what = o.lines.map(l => `${l.qty} × ${getProcurementView(d.id).items.find(i => i.id === l.itemId)?.name || l.itemId}`).join(', ');
  body.append(
    top,
    el('div', 'mi-product-sub', what),
    el('div', 'mi-product-sub', fill(o.feeCents ? S.orderLine : S.orderLineFree, { n: o.lines.length, amount: money(total), fee: money(o.feeCents) })),
    el('div', 'mi-product-sub', `${fill(S.eta, { eta: etaText(o) })} · ${o.auto ? S.autoTag : S.manualTag}`),
  );
  if (o.rolled) body.append(el('div', 'mi-product-sub mi-note-warn', fill(S.rolled, { n: o.rolled })));
  row.append(body);
  if (o.status === 'scheduled') row.append(button(S.cancel, { variant: 'cream', small: true, cls: 'mi-product-buy', onClick: () => cancel(o) }));
  return row;
}

function historyRow(h) {
  const outcome = S.outcome[h.outcome] + (h.outcome === 'cancelled' && h.reason ? ` (${S.cancelReasons[h.reason] || h.reason})` : '');
  const row = el('div', 'mi-product mi-delivery-item');
  const body = el('div', 'mi-product-body');
  const top = el('div', 'mi-product-top');
  top.append(el('span', 'mi-product-name', outcome), chip(h.auto ? S.autoTag : S.manualTag, 'neutral'));
  body.append(top, el('div', 'mi-product-sub', fill(S.historyLine, {
    day: h.day, time: clockText(h.hour), supplier: supplierName(h.supplierId), n: h.lines.length, amount: money(h.goodsCents + h.feeCents),
  })));
  row.append(body);
  return row;
}

function mount(view) {
  d = { view, id: null, builtFor: undefined, ordersKey: '', historyKey: '' };
}

function show(id) {
  if (!d) return;
  d.id = id || G.business?.businessId || null;
  d.ordersKey = d.historyKey = '';
  build();
}

function refresh() {
  if (!d?.id) return;
  const v = getProcurementView(d.id);
  if (d.builtFor !== (v.items.length ? d.id : null)) build();
  if (!v.items.length) return;

  setText(d.clock, fill(S.now, { day: G.day, time: v.clock }));
  setText(d.auto, v.autoRunning ? S.autoOn : v.smartOwned ? S.autoPaused : S.autoNeedsTier);
  setClass(d.auto, 'mi-note-warn', v.smartOwned && !v.autoRunning);
  setText(d.spent, fill(S.spent, { spent: money(v.spentCents), limit: money(v.limitCents), reserve: money(automationState().reserveCents || 0) }));

  const ordersKey = v.orders.map(o => `${o.id}:${o.status}:${o.day}:${o.hour}:${o.rolled}`).join('|');
  if (ordersKey !== d.ordersKey) {
    d.ordersKey = ordersKey;
    d.orders.replaceChildren(...(v.orders.length ? v.orders.map(orderRow) : [el('div', 'mi-note', S.noOrders)]));
  }
  const historyKey = v.history.map(h => h.id).join('|');
  if (historyKey !== d.historyKey) {
    d.historyKey = historyKey;
    d.history.replaceChildren(...(v.history.length ? v.history.map(historyRow) : [el('div', 'mi-note', S.noHistory)]));
  }

  for (const item of v.items) {
    const ref = d.rows[item.id];
    if (!ref) continue;
    const [st, tone] = itemStatus(item);
    ref.status.setTone(tone);
    setText(ref.status, S.itemStatus[st]);
    setText(ref.have, fill(S.have, { held: item.held, min: item.setting.min, target: item.setting.target })
      + (item.pending ? fill(S.onOrder, { n: item.pending }) : ''));
    setText(ref.sup, fill(S.supplierLine, { supplier: supplierName(item.setting.supplier), price: money(item.unitCents) }));
    const qty = orderQtyFor(item);
    const q = qty > 0 ? quoteOrder(d.id, item.setting.supplier, [{ itemId: item.id, qty }]) : null;
    if (q?.ok) {
      const eta = etaText(q.slot);
      setText(ref.quote, fill(q.feeCents ? S.quote : S.quoteFree, { qty, goods: money(q.goodsCents), fee: money(q.feeCents), eta }));
    } else {
      setText(ref.quote, q ? S.reasons[q.reason] || '' : item.space < 1 ? S.reasons.storeroom_full : S.atTarget);
    }
    ref.quote.classList.toggle('mi-note-warn', (!!q && !q.ok) || (!q && item.space < 1));
    ref.order.disabled = !q?.ok;
    ref.order.setLabel(q ? fill(S.orderButton, { qty, amount: money(q.totalCents ?? 0) }) : S.atTarget);
    ref.auto.sync();
    ref.min.setRange(0, Math.max(0, item.setting.target - 1));
    ref.min.setValue(item.setting.min, false);
    ref.target.setValue(item.setting.target, false);
    ref.supplierSeg?.sync();
    ref.prio.sync();
  }
}

export const deliveriesPanel = {
  id: 'deliveries',
  nav: 'businesses',
  title: S.title,
  subtitle: () => getCatalogEntry(d?.id)?.name || '',
  icon: () => A.truck,
  mount,
  show,
  refresh,
};
