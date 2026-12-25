// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Confirmations with estimates
// ═══════════════════════════════════════════════════════════════
// Hiring and buying show what changes (wages, running costs, how long
// cash lasts) before the player agrees. Numbers come from decisions.js
// and are labelled as estimates.

import { GAME_UI } from '../../ui-config.js';
import { getCatalogEntry } from '../../business-registry.js';
import { hireStaff } from '../../ownership.js';
import { hireEstimate, purchaseEstimate } from '../../decisions.js';
import { formatMoney } from '../../format.js';
import { fromCents } from '../../inventory.js';
import { el, confirmDialog, fill } from '../ui-kit.js';

const D = GAME_UI.strings.decide;
const A = GAME_UI.art;
const money = (cents) => formatMoney(fromCents(cents), { cents: cents % 100 !== 0 });

function lines(texts) {
  const box = el('div');
  for (const t of texts.filter(Boolean)) box.append(el('div', 'mi-note', t));
  return box;
}

export function hireLines(id, roleKey) {
  const e = hireEstimate(id, roleKey);
  const business = getCatalogEntry(id)?.name || id;
  return [
    fill(D.hireWage, { wage: money(e.wageCents) }),
    fill(D.hireCount, { title: e.title, business, from: e.inRole, to: e.inRole + 1 }),
    fill(D.hirePayroll, {
      business, from: money(e.payrollCents), to: money(e.payrollAfterCents),
      costFrom: money(e.dailyCostCents), costTo: money(e.dailyCostAfterCents),
    }),
    e.coverAfter === 0 ? D.hireCoverNone : fill(D.hireCover, { from: e.coverNow ?? '–', to: e.coverAfter ?? '–' }),
    e.does,
    D.hireNote,
  ];
}

// Shows the estimate, then hires. Resolves to hireStaff's result, or null
// when the player cancels.
export async function confirmHire(id, roleKey) {
  const e = hireEstimate(id, roleKey);
  const ok = await confirmDialog({
    title: fill(D.hireTitle, { title: e.title.toLowerCase() }),
    body: lines(hireLines(id, roleKey)),
    confirmLabel: fill(D.hireButton, { wage: money(e.wageCents) }), tone: 'green', art: A.staff,
  });
  if (ok !== true) return null;
  return hireStaff(id, roleKey);
}

// The cash and running-cost lines for any purchase.
export function purchaseLines(costRands, upkeepPerDay = 0) {
  const e = purchaseEstimate(costRands, upkeepPerDay);
  const out = [fill(D.buyAfter, { after: money(e.afterCents) })];
  if (e.dailyAfterCents > 0) {
    out.push(e.coverAfter === 0
      ? fill(D.buyCoverNone, { daily: money(e.dailyAfterCents) })
      : fill(D.buyCover, { daily: money(e.dailyAfterCents), days: e.coverAfter }));
  }
  return out;
}

// How long an item's stock lasts (stockEstimate), for stock lists.
export function stockLine(o) {
  if (!o) return '';
  if (!(o.ratePerDay > 0)) return D.stockNoRate;
  const rate = o.ratePerDay >= 10 ? Math.round(o.ratePerDay) : Math.round(o.ratePerDay * 10) / 10;
  return fill(D.stockLasts, { days: Math.round(o.daysLeft), rate });
}

// What may spoil before it sells, or '' when nothing should.
export function spoilLine(o) {
  if (!o?.perishable || !(o.ratePerDay > 0) || !(o.spoilUnits > 0)) return '';
  return fill(D.stockSpoil, { n: o.spoilUnits, days: o.spoilInDays });
}

// When equipment is likely to slow work and break (wearEstimate), or ''
// once broken or not wearing.
export function wearLine(o) {
  if (!o || o.daysToBroken <= 0) return '';
  const sales = o.salesPerDay >= 10 ? Math.round(o.salesPerDay) : Math.round(o.salesPerDay * 10) / 10;
  return o.daysToWorn > 0
    ? fill(D.wearSoon, { worn: o.daysToWorn, broken: o.daysToBroken, sales })
    : fill(D.wearWorn, { broken: o.daysToBroken, sales });
}

export async function confirmPurchase({ title, intro, details = [], costRands, upkeepPerDay = 0, confirmLabel, art = A.cashStack }) {
  const ok = await confirmDialog({
    title, body: lines([intro, ...details, ...purchaseLines(costRands, upkeepPerDay)]), confirmLabel, tone: 'green', art,
  });
  return ok === true;
}
