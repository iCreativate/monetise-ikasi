// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Price control for one product or menu item
// ═══════════════════════════════════════════════════════════════
// A stepper in PRICING steps between the lowest and highest price allowed,
// a reset to the market (list) price, and what the price does: how many
// customers still buy, the margin, and a warning when it is below cost or
// too dear. Writes through ownership.js setItemPrice.

import { GAME_UI } from '../../ui-config.js';
import { PRICING } from '../../business-config.js';
import { priceRange, priceCents, unitCostCents, acceptChance } from '../../pricing.js';
import { setItemPrice } from '../../ownership.js';
import { ledgerFor } from '../../empire.js';
import { formatMoney } from '../../format.js';
import { el, button, stepper, setText, fill } from '../ui-kit.js';

const S = GAME_UI.strings.pricing;
const money = (cents) => formatMoney(cents / 100, { cents: true });

// compact: one line of notes, for lists.
export function priceControl({ compact = false } = {}) {
  const st = { businessId: null, def: null, item: null, step: PRICING.stepCents };
  const root = el('div', compact ? 'mi-price mi-price-compact' : 'mi-price');
  const head = el('div', 'mi-price-head');
  const val = stepper({ min: 1, max: 1, value: 1, format: (n) => money(n * st.step), onChange: (n) => apply(n * st.step) });
  const reset = button(S.reset, { variant: 'cream', small: true, onClick: () => apply(priceRange(st.item).list) });
  if (compact) head.append(val.root, reset);
  else head.append(el('span', 'mi-qty-label', S.yourPrice), val.root);
  const notes = el('div', 'mi-price-notes');
  const line = el('div', 'mi-price-note');
  const warn = el('div', 'mi-price-note mi-price-warn');
  notes.append(line);
  if (!compact) {
    const more = el('div', 'mi-price-note');
    const margin = el('div', 'mi-price-note');
    notes.append(more, margin);
    st.more = more;
    st.margin = margin;
  }
  notes.append(warn);
  root.append(head);
  if (!compact) root.append(reset);
  root.append(notes);

  function apply(cents) {
    if (!st.item) return;
    setItemPrice(st.businessId, st.item.id, cents);
    refresh();
  }

  function refresh() {
    const { def, item } = st;
    const ledger = st.businessId ? ledgerFor(st.businessId) : null;
    if (!def || !item || !ledger) return;
    const range = priceRange(item);
    const price = priceCents(item, ledger);
    const cost = unitCostCents(def, item);
    const share = Math.round(acceptChance(def, item, ledger) * 100);
    const marginPct = price > 0 ? Math.round((price - cost) / price * 100) : 0;
    val.setRange(range.min / st.step, range.max / st.step);
    val.setValue(price / st.step, false);
    reset.disabled = price === range.list;
    if (compact) {
      setText(line, fill(S.compact, { list: money(range.list), margin: marginPct, share }));
    } else {
      setText(line, fill(S.range, { list: money(range.list), min: money(range.min), max: money(range.max) }));
      setText(st.more, fill(S.willPay, { share }));
      setText(st.margin, fill(S.margin, { margin: marginPct, profit: money(price - cost) }));
    }
    const index = price / range.list;
    let text = '', tone = '';
    if (price < cost) { text = fill(S.belowCost, { amount: money(cost - price) }); tone = 'bad'; }
    else if (index > 1 + 1 / PRICING.dearPenalty) { text = S.dear; tone = 'bad'; }
    else if (index > 1) { text = S.steep; tone = 'warn'; }
    else if (index < 1) { text = S.cheap; tone = 'good'; }
    setText(warn, text);
    warn.hidden = !text;
    warn.dataset.tone = tone;
  }

  return {
    root,
    show(businessId, def, item) {
      st.businessId = businessId;
      st.def = def;
      st.item = item;
      refresh();
    },
    refresh,
  };
}
