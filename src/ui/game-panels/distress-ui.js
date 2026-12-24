// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Arrears and loan dialogs
// ═══════════════════════════════════════════════════════════════
// Shared by the Businesses panel and each business's panel: paying what a
// business owes, borrowing and repaying (distress.js). Every action shows
// the amount and the cash left before the player agrees.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { getCatalogEntry } from '../../business-registry.js';
import { DISTRESS } from '../../business-config.js';
import { formatMoney } from '../../format.js';
import { toCents, fromCents } from '../../inventory.js';
import {
  checkPayArrears, payArrears, checkLoan, takeLoan, checkRepayLoan, repayLoanNow, getLoan,
  businessArrearsCents,
} from '../../distress.js';
import { loanOwedCents } from '../../distress-rules.js';
import { showToast } from '../toast.js';
import { el, button, confirmDialog, infoDialog, fill } from '../ui-kit.js';

const D = GAME_UI.strings.distress;
const A = GAME_UI.art;
export const money = (cents) => formatMoney(fromCents(cents), { cents: cents % 100 !== 0 });

// What a Pay button offers: as much as cash covers, or the full amount
// (with the button disabled) when there is no cash.
export function payLabel(id) {
  const owed = businessArrearsCents(id);
  const cash = Math.max(0, toCents(G.money));
  return fill(D.payButton, { amount: money(cash > 0 ? Math.min(owed, cash) : owed) });
}

function reason(r) {
  showToast(D.reasons[r.reason] || r.reason, { kind: 'warning' });
}

// The line describing what a business owes, or '' when nothing is.
export function arrearsLine(id, record) {
  const owed = businessArrearsCents(id);
  if (owed <= 0) return '';
  if (record?.closedFor === 'arrears') return fill(D.closedLine, { amount: money(owed) });
  const left = Math.max(0, DISTRESS.closeAfterDays - (record?.arrearsDays || 0));
  const when = record?.status !== 'operational' ? '' : left > 1 ? fill(D.owedSoon, { days: left }) : D.owedNow;
  return [fill(D.owedLine, { amount: money(owed) }), when].filter(Boolean).join(' · ');
}

export async function confirmPayArrears(id) {
  const check = checkPayArrears(id);
  if (!check.ok) { reason(check); return; }
  const name = getCatalogEntry(id)?.name || id;
  const cash = toCents(G.money);
  const body = check.leftCents > 0
    ? fill(D.payPartBody, { cash: money(cash), amount: money(check.payCents), owed: money(check.owedCents), left: money(check.leftCents) })
    : fill(D.payBody, { amount: money(check.payCents), after: money(cash - check.payCents) });
  const ok = await confirmDialog({
    title: fill(D.payTitle, { business: name }), body,
    confirmLabel: fill(D.payButton, { amount: money(check.payCents) }), tone: 'orange', art: A.cashStack,
  });
  if (!ok) return;
  const res = payArrears(id);
  if (res.ok) showToast(fill(D.paid, { amount: money(res.paidCents) }), { kind: 'success' });
  else reason(res);
}

// Lists every amount on offer with its full cost; borrowing is one tap on
// an amount, then a confirmation.
export async function openLoanDialog() {
  const offer = checkLoan();
  if (!offer.ok) {
    await infoDialog({ title: D.loanTitle, body: offer.reason === 'has_loan' ? D.loanHas : D.loanNone, okLabel: D.ok, art: A.cashStack, tone: 'orange' });
    return;
  }
  let chosen = null;
  const body = el('div');
  body.append(el('div', 'mi-note', fill(D.loanIntro, { every: offer.terms[0].everyDays })));
  const list = el('div', 'mi-loan-options');
  const buttons = offer.terms.map(t => {
    const b = button(fill(D.loanOption, {
      amount: money(t.principalCents), total: money(t.totalCents), n: t.instalments,
      instalment: money(t.instalmentCents), fee: money(t.feeCents),
    }), {
      variant: 'cream', small: true,
      onClick: () => {
        chosen = t;
        for (const x of buttons) x.classList.toggle('mi-selected', x === b);
      },
    });
    list.append(b);
    return b;
  });
  body.append(list);
  const ok = await confirmDialog({ title: D.loanTitle, body, confirmLabel: D.borrow, tone: 'orange', art: A.cashStack });
  if (!ok || !chosen) return;
  const res = takeLoan(chosen.principalCents);
  if (res.ok) {
    showToast(fill(D.loanTaken, {
      amount: money(res.terms.principalCents), instalment: money(res.terms.instalmentCents), day: res.loan.nextDueDay,
    }), { kind: 'success' });
  } else reason(res);
}

export async function confirmRepayLoan() {
  const check = checkRepayLoan();
  if (!check.ok) { reason(check); return; }
  const cash = toCents(G.money);
  const ok = await confirmDialog({
    title: D.repayTitle,
    body: fill(D.repayBody, { amount: money(check.payCents), left: money(check.leftCents), after: money(cash - check.payCents) }),
    confirmLabel: fill(D.payButton, { amount: money(check.payCents) }), tone: 'orange', art: A.cashStack,
  });
  if (!ok) return;
  const res = repayLoanNow();
  if (res.ok) showToast(fill(D.repaid, { amount: money(res.paidCents) }), { kind: 'success' });
  else reason(res);
}

// One line about the loan, or '' with none.
export function loanLine() {
  const loan = getLoan();
  const owed = loanOwedCents(loan);
  if (owed <= 0) return '';
  const line = fill(D.loanLine, {
    left: money(owed), next: money(Math.min(owed, loan.dueCents + loan.instalmentCents)), day: loan.nextDueDay,
  });
  return loan.dueCents > 0 ? `${line} · ${fill(D.loanDueLine, { due: money(loan.dueCents), fees: money(loan.lateFeesCents) })}` : line;
}
