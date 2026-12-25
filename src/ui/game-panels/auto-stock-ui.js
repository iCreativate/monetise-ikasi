// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Auto Stock: daily stock budget and restock rules
// ═══════════════════════════════════════════════════════════════
// One business's Daily Auto-Stock: the switch, the daily budget, what was
// spent and is left today, deliveries booked, what could not be ordered
// and why, each product's restock rules, and the purchases auto-stock
// made. Reads and writes the real state through procurement.js.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { getCatalogEntry } from '../../business-registry.js';
import { supplierDef } from '../../procurement-rules.js';
import { getProcurementView, setItemSetting, setAutoStock, etaText } from '../../procurement.js';
import { fromCents } from '../../inventory.js';
import { formatMoney } from '../../format.js';
import {
  el, button, chip, section, stepper, toggleRow, segmented, keyValueList, setText, setClass, fill,
} from '../ui-kit.js';
import { openPanel } from '../sheet.js';

const P = GAME_UI.strings.procurement;
const S = P.auto;
const A = GAME_UI.art;
const money = cents => formatMoney(fromCents(cents), { cents: true });
const CAP_STEP = 5000;
const CAP_STEPS = 60;

let d = null;

function itemName(v, itemId) {
  return v.items.find(i => i.id === itemId)?.name || itemId;
}

function linesText(v, lines) {
  return lines.map(l => `${l.qty} × ${itemName(v, l.itemId)}`).join(', ');
}

function build() {
  const view = d.view;
  view.replaceChildren();
  d.rows = {};
  const v = getProcurementView(d.id);
  d.builtFor = v.items.length ? d.id : null;
  if (!v.items.length) {
    view.append(el('div', 'mi-note', P.noBusiness));
    return;
  }

  view.append(el('div', 'mi-note', S.intro));
  d.enable = toggleRow(S.enable, { get: () => getProcurementView(d.id).autoOn, set: on => { setAutoStock(d.id, { on }); refresh(); } });
  d.state = el('div', 'mi-note');
  view.append(d.enable.root, d.state);

  const budgetRow = el('div', 'mi-row');
  budgetRow.append(el('span', 'mi-row-label', S.budget));
  const field = el('label', 'mi-money-field');
  d.budget = el('input', 'mi-money-input');
  d.budget.type = 'number';
  d.budget.min = '0';
  d.budget.step = '50';
  d.budget.inputMode = 'numeric';
  d.budget.setAttribute('aria-label', S.budget);
  d.budget.value = String(Math.round(v.limitCents / 100));
  d.budget.addEventListener('change', () => {
    const rands = Math.max(0, Math.round(Number(d.budget.value) || 0));
    setAutoStock(d.id, { budgetCents: rands * 100 });
    refresh();
  });
  field.append('R', d.budget);
  budgetRow.append(field);
  view.append(budgetRow, el('div', 'mi-note', S.budgetNote));

  const facts = keyValueList([
    ['spent', S.spent], ['left', S.left], ['pending', S.pending], ['stockToday', S.stockToday], ['cash', S.cashForStock],
  ]);
  d.facts = facts.refs;
  view.append(facts.root, el('div', 'mi-note', S.cashForStockNote));

  view.append(section(S.deferredHeading));
  d.deferred = el('div', 'mi-products');
  view.append(d.deferred);
  d.shortHead = section(S.shortHeading);
  d.short = el('div', 'mi-products');
  view.append(d.shortHead, d.short);

  view.append(section(S.rulesHeading), el('div', 'mi-note', S.rulesNote));
  const grid = el('div', 'mi-products');
  for (const item of v.items) {
    const row = el('div', 'mi-product mi-delivery-item');
    const body = el('div', 'mi-product-body');
    const top = el('div', 'mi-product-top');
    const status = chip('', 'neutral');
    top.append(el('span', 'mi-product-name', item.icon ? `${item.icon} ${item.name}` : item.name), status);
    const have = el('div', 'mi-product-sub');
    const settings = el('div', 'mi-delivery-settings');
    settings.hidden = true;
    const set = patch => { setItemSetting(d.id, item.id, patch); refresh(); };
    const cur = () => getProcurementView(d.id).items.find(i => i.id === item.id)?.setting || item.setting;
    const auto = toggleRow(S.auto, { get: () => cur().auto, set: on => set({ auto: on }) });
    const stepRow = (label, opts) => {
      const r = el('div', 'mi-row');
      const s = stepper(opts);
      r.append(el('span', 'mi-row-label', label), s.root);
      settings.append(r);
      return s;
    };
    settings.append(auto.root);
    const min = stepRow(S.min, { min: 0, max: Math.max(0, item.cap - 1), value: item.setting.min, onChange: n => set({ min: n }) });
    const target = stepRow(S.target, { min: 1, max: item.cap, value: item.setting.target, onChange: n => set({ target: n }) });
    const max = stepRow(S.max, { min: 1, max: item.cap, value: item.setting.max, onChange: n => set({ max: n }) });
    const cap = stepRow(S.dayCap, {
      min: 0, max: CAP_STEPS, value: Math.round(item.setting.dayCapCents / CAP_STEP),
      format: n => (n ? money(n * CAP_STEP) : S.noCap), onChange: n => set({ dayCapCents: n * CAP_STEP }),
    });
    settings.append(el('div', 'mi-row-label', S.priority));
    const prio = segmented(Object.entries(P.priorities), { get: () => cur().priority, set: p => set({ priority: p }) });
    settings.append(prio.root);
    const actions = el('div', 'mi-actions');
    actions.append(button(P.settings, { variant: 'cream', small: true, onClick: () => { settings.hidden = !settings.hidden; } }));
    body.append(top, have, actions, settings);
    row.append(body);
    grid.append(row);
    d.rows[item.id] = { status, have, auto, min, target, max, cap, prio };
  }
  view.append(grid);

  view.append(section(S.historyHeading));
  d.history = el('div', 'mi-products');
  view.append(d.history);
  const more = el('div', 'mi-actions');
  more.append(button(P.open, { variant: 'cream', small: true, iconSrc: A.truck, onClick: () => openPanel('deliveries', d.id, { push: true }) }));
  view.append(more);
}

function purchaseRow(v, o, status) {
  const row = el('div', 'mi-product mi-delivery-item');
  const body = el('div', 'mi-product-body');
  const top = el('div', 'mi-product-top');
  top.append(el('span', 'mi-product-name', `${supplierDef(o.supplierId)?.icon || ''} ${supplierDef(o.supplierId)?.name || o.supplierId}`),
    chip(S.status[status], status === 'cancelled' ? 'warn' : status === 'delivered' ? 'good' : 'neutral'));
  body.append(top, el('div', 'mi-product-sub', fill(S.historyLine, {
    day: o.placedDay, supplier: supplierDef(o.supplierId)?.name || '', what: linesText(v, o.lines), amount: money(o.goodsCents + o.feeCents),
  })));
  if (status === 'booked' || status === 'on_the_way') body.append(el('div', 'mi-product-sub', fill(P.eta, { eta: etaText(o) })));
  row.append(body);
  return row;
}

function mount(view) {
  d = { view, id: null, builtFor: undefined, key: '' };
}

function show(id) {
  if (!d) return;
  d.id = id || G.business?.businessId || null;
  d.key = '';
  build();
}

function refresh() {
  if (!d?.id) return;
  const v = getProcurementView(d.id);
  if (d.builtFor !== (v.items.length ? d.id : null)) build();
  if (!v.items.length) return;

  d.enable.sync();
  setText(d.state, v.autoRunning ? fill(S.running, { time: v.clock }) : v.autoOn ? S.notTrading : S.off);
  setClass(d.state, 'mi-note-warn', v.autoOn && !v.autoRunning);
  if (document.activeElement !== d.budget) d.budget.value = String(Math.round(v.limitCents / 100));
  setText(d.facts.spent, `${money(v.spentCents)} / ${money(v.limitCents)}`);
  setText(d.facts.left, money(v.leftCents));
  d.facts.left.classList.toggle('neg', v.autoOn && v.leftCents <= 0);
  setText(d.facts.pending, fill(S.pendingValue, { n: v.orders.length, amount: money(v.pendingCents) }));
  setText(d.facts.stockToday, money(v.stockSpentTodayCents));
  setText(d.facts.cash, money(v.cashForStockCents));

  const auto = v.history.filter(h => h.auto).slice(0, 12);
  const pendingAuto = v.orders.filter(o => o.auto);
  const key = [
    v.deferred.map(x => `${x.itemId}:${x.reason}:${x.qty}`).join(','),
    v.short.map(x => `${x.itemId}:${x.days}`).join(','),
    pendingAuto.map(o => `${o.id}:${o.status}`).join(','),
    auto.map(h => h.id).join(','),
  ].join('|');
  if (key !== d.key) {
    d.key = key;
    d.deferred.replaceChildren(...(v.deferred.length
      ? v.deferred.map(x => el('div', 'mi-note mi-note-warn', fill(S.deferredLine, { item: itemName(v, x.itemId), reason: S.reasonText[x.reason] || x.reason })
        + (x.qty > 0 ? fill(S.partial, { qty: x.qty, wanted: x.wanted }) : '')))
      : [el('div', 'mi-note', S.noDeferred)]));
    d.shortHead.hidden = d.short.hidden = !v.short.length;
    d.short.replaceChildren(...v.short.map(x => el('div', 'mi-note mi-note-warn', fill(S.shortLine, { item: itemName(v, x.itemId), days: x.days }))));
    const rows = [
      ...pendingAuto.map(o => purchaseRow(v, o, o.status === 'on_the_way' ? 'on_the_way' : 'booked')),
      ...auto.map(h => purchaseRow(v, h, h.outcome)),
    ];
    d.history.replaceChildren(...(rows.length ? rows : [el('div', 'mi-note', S.noHistory)]));
  }

  for (const item of v.items) {
    const ref = d.rows[item.id];
    if (!ref) continue;
    const s = item.setting;
    const low = item.pending === 0 && item.held <= s.min;
    ref.status.setTone(item.pending > 0 ? 'neutral' : low ? 'warn' : 'good');
    setText(ref.status, P.itemStatus[item.pending > 0 ? 'on_order' : low ? 'reorder' : 'ok']);
    setText(ref.have, fill(S.itemLine, { held: item.held, min: s.min, target: s.target, max: s.max })
      + (item.pending ? fill(S.onOrder, { n: item.pending }) : ''));
    ref.auto.sync();
    ref.min.setRange(0, Math.max(0, s.target - 1));
    ref.min.setValue(s.min, false);
    ref.target.setRange(Math.max(1, s.min + 1), s.max);
    ref.target.setValue(s.target, false);
    ref.max.setRange(Math.max(1, s.target), item.cap);
    ref.max.setValue(s.max, false);
    ref.cap.setValue(Math.round(s.dayCapCents / CAP_STEP), false);
    ref.prio.sync();
  }
}

export const autoStockPanel = {
  id: 'autostock',
  nav: 'businesses',
  title: S.title,
  subtitle: () => getCatalogEntry(d?.id)?.name || S.subtitle,
  icon: () => A.truck,
  mount,
  show,
  refresh,
};
