// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Save panel, load notices and the away summary
// ═══════════════════════════════════════════════════════════════

import { GAME_UI } from '../../ui-config.js';
import { SAVE_CONFIG, OFFLINE } from '../../save-config.js';
import { saveNow, getSaveStatus } from '../../save.js';
import { formatMoney } from '../../format.js';
import { getCatalogEntry } from '../../business-registry.js';
import { showToast } from '../toast.js';
import { el, button, card, section, keyValueList, setText, setClass, fill, confirmDialog, infoDialog } from '../ui-kit.js';

const S = GAME_UI.strings.save;
const W = GAME_UI.strings.away;
const A = GAME_UI.art;

function duration(ms) {
  const totalMin = Math.round(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? fill(W.hours, { h, m }) : fill(W.minutes, { m });
}

// ─── Load notices ──────────────────────────────────────────
// Call after the run has started, so the notice lands in the restored log.
export function showLoadNotice(status) {
  if (status === 'recovered') showToast(S.recovered, { kind: 'warning' });
  else if (status === 'unavailable') showToast(`⚠️ ${S.unavailable}`, { kind: 'warning' });
  else if (status === 'reset' || status === 'too_new') {
    infoDialog({ title: S.problemTitle, body: status === 'reset' ? S.reset : S.tooNew, okLabel: S.ok, art: A.alert, tone: 'orange' });
  }
}

// ─── Away summary ──────────────────────────────────────────
export function showAwaySummary(s) {
  const kv = keyValueList([
    ['away', W.awayFor],
    ['traded', W.traded],
    ['served', W.served],
    ['lost', W.lost],
    ['takings', W.takings],
    ['expenses', W.expenses],
    ...(s.interest > 0 ? [['interest', W.interest]] : []),
    ...(s.loanPaidCents > 0 ? [['loan', W.loanPaid]] : []),
    ['cash', W.cashChange],
    ['profit', W.profit],
    ['xp', W.xp],
  ]);
  const r = kv.refs;
  setText(r.away, s.capped ? fill(W.counted, { time: duration(s.awayMs), max: OFFLINE.maxHours }) : duration(s.awayMs));
  setText(r.traded, s.daysClosed > 0 ? `${duration(s.tradedHours * 3600000)} · ${W.days}: ${s.daysClosed}` : duration(s.tradedHours * 3600000));
  setText(r.served, s.served);
  setText(r.lost, s.lost);
  setText(r.takings, formatMoney(s.revenueCents / 100, { cents: true }));
  setText(r.expenses, formatMoney(-s.expensesCents / 100, { cents: true }));
  if (r.interest) setText(r.interest, formatMoney(s.interest));
  if (r.loan) setText(r.loan, formatMoney(-s.loanPaidCents / 100, { cents: true }));
  setText(r.cash, `${s.cashChange >= 0 ? '+' : ''}${formatMoney(s.cashChange, { cents: true })}`);
  setClass(r.cash, 'pos', s.cashChange > 0);
  setClass(r.cash, 'neg', s.cashChange < 0);
  const profit = (s.revenueCents - s.cogsCents - s.expensesCents) / 100;
  setText(r.profit, formatMoney(profit, { cents: true }));
  setClass(r.profit, 'pos', profit > 0);
  setClass(r.profit, 'neg', profit < 0);
  setText(r.xp, `+${s.xpGained}`);

  const body = el('div', 'mi-away');
  body.append(kv.root);
  if (s.businesses?.length > 1) {
    for (const x of s.businesses) {
      const name = getCatalogEntry(x.id)?.name || x.id;
      body.append(el('div', 'mi-note', fill(W.perBusiness, {
        name, served: x.served, takings: formatMoney(x.revenueCents / 100, { cents: true }),
      })));
    }
  }
  const NOTES = { sold_out: W.soldOut, no_sales: W.noSales, no_cash: W.noCash };
  const note = NOTES[s.stopped] || (s.customers === 0 ? W.quiet : '');
  if (note) body.append(el('div', 'mi-note mi-away-note', note));
  for (const text of s.notices || []) body.append(el('div', 'mi-note mi-away-note', text));
  return infoDialog({ title: W.title, body, okLabel: W.ok, art: A.cashStack });
}

// ─── Save panel ────────────────────────────────────────────
let r = null;

function mount(view) {
  r = {};
  const status = card({ art: A.chest, title: S.title, sub: '' });
  r.status = status;
  r.save = button(S.saveNow, {
    variant: 'green', small: true,
    onClick: () => { if (saveNow('manual')) showToast(S.saved); refresh(); },
  });
  status.tail.append(r.save);
  r.warning = el('div', 'mi-note mi-save-warning');

  const idle = card({ art: A.cashStack, title: S.idleTitle, sub: fill(S.idleText, { hours: OFFLINE.maxHours }) });
  const reset = button(S.newGame, {
    variant: 'red',
    onClick: async () => {
      const ok = await confirmDialog({ title: S.newGameTitle, body: S.newGameBody, confirmLabel: S.newGameConfirm, tone: 'red', art: A.alert });
      if (ok) window.dispatchEvent(new Event('studio-tycoon-restart'));
    },
  });
  view.append(
    status.root,
    r.warning,
    el('div', 'mi-note', fill(S.auto, { seconds: SAVE_CONFIG.autosaveSeconds })),
    section(S.idleTitle),
    idle.root,
    reset,
  );
}

function ago(ms) {
  if (ms < 5000) return S.justNow;
  if (ms < 60000) return fill(S.secondsAgo, { n: Math.floor(ms / 1000) });
  return fill(S.minutesAgo, { n: Math.floor(ms / 60000) });
}

function refresh() {
  if (!r) return;
  const st = getSaveStatus();
  setText(r.status.sub, st.lastSavedAt ? fill(S.lastSaved, { when: ago(Date.now() - st.lastSavedAt) }) : S.notYet);
  const warning = !st.available ? S.unavailable : st.readOnly ? S.readOnly : st.error ? S.failed : '';
  setText(r.warning, warning);
  r.warning.hidden = !warning;
  r.save.disabled = !st.active || st.readOnly || !st.available;
}

export const savePanel = {
  id: 'save',
  nav: 'more',
  title: S.title,
  subtitle: S.subtitle,
  icon: A.chest,
  mount,
  refresh,
};
