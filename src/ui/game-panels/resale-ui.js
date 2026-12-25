// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Selling stock and equipment back (dialogs)
// ═══════════════════════════════════════════════════════════════
// Each sale shows what the player gets, what it cost and what it means
// for the business before they agree (resale.js).

import { GAME_UI } from '../../ui-config.js';
import { getCatalogEntry } from '../../business-registry.js';
import { DISTRESS } from '../../business-config.js';
import { checkSellEquipment, sellEquipment, stockResaleList, checkSellStock, sellStock } from '../../resale.js';
import { showToast } from '../toast.js';
import { el, button, confirmDialog, infoDialog, fill } from '../ui-kit.js';
import { money } from './distress-ui.js';

const R = GAME_UI.strings.resale;
const A = GAME_UI.art;
const pct = (share) => Math.round(share * 100);

function reason(r) {
  showToast(R.reasons[r.reason] || r.reason, { kind: 'warning' });
}

export async function confirmSellEquipment(id, equipmentId) {
  const check = checkSellEquipment(id, equipmentId);
  if (!check.ok) { reason(check); return; }
  const name = getCatalogEntry(id)?.name || id;
  const lines = [fill(R.sellBody, {
    amount: money(check.valueCents), share: pct(DISTRESS.resale.equipmentShare),
    price: money(check.priceCents), pct: Math.round(check.condition),
  })];
  if (check.closes) lines.push(fill(R.sellClosesBody, { business: name, price: money(check.priceCents) }));
  const ok = await confirmDialog({
    title: fill(R.sellTitle, { item: check.name.toLowerCase() }), body: lines.join(' '),
    confirmLabel: fill(R.sellButton, { amount: money(check.valueCents) }), tone: 'orange', art: A.cashStack,
  });
  if (!ok) return;
  const res = sellEquipment(id, equipmentId);
  if (res.ok) showToast(fill(R.sold, { item: res.name.toLowerCase(), amount: money(res.valueCents) }), { kind: res.closes ? 'warning' : 'success' });
  else reason(res);
}

// Every item that can go back, all chosen at first; tapping one leaves it
// out. The total under the list follows the choice.
export async function openSellStockDialog(id) {
  const items = stockResaleList(id);
  if (!items.length) {
    await infoDialog({ title: R.stockTitle, body: R.stockNone, okLabel: R.ok, art: A.chest, tone: 'orange' });
    return;
  }
  const chosen = new Set(items.map(x => x.id));
  const body = el('div');
  body.append(el('div', 'mi-note', fill(R.stockIntro, { share: pct(DISTRESS.resale.stockShare) })));
  const list = el('div', 'mi-loan-options');
  const total = el('div', 'mi-note');
  const update = () => {
    const pick = items.filter(x => chosen.has(x.id));
    const value = pick.reduce((s, x) => s + x.valueCents, 0);
    const cost = pick.reduce((s, x) => s + x.costCents, 0);
    total.textContent = fill(R.stockTotal, { amount: money(value), cost: money(cost), loss: money(cost - value) });
  };
  for (const x of items) {
    const b = button(fill(R.stockRow, { name: x.name, units: x.units, amount: money(x.valueCents), cost: money(x.costCents) }), {
      variant: 'cream', small: true,
      onClick: () => {
        if (chosen.has(x.id)) chosen.delete(x.id); else chosen.add(x.id);
        b.classList.toggle('mi-selected', chosen.has(x.id));
        update();
      },
    });
    b.classList.add('mi-selected');
    list.append(b);
  }
  body.append(list, total);
  update();
  const ok = await confirmDialog({ title: R.stockTitle, body, confirmLabel: R.stockConfirm, tone: 'orange', art: A.chest });
  if (!ok) return;
  const check = checkSellStock(id, [...chosen]);
  if (!check.ok) { reason(check); return; }
  const res = sellStock(id, [...chosen]);
  if (res.ok) showToast(fill(R.stockSold, { units: res.units, amount: money(res.proceedsCents) }), { kind: 'success' });
  else reason(res);
}
