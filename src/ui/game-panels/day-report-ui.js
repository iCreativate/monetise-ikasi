// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — End-of-day report dialog
// ═══════════════════════════════════════════════════════════════
// Shows what actually happened at the last day close for every owned
// business (day-report.js): takings, costs, profit, lost sales by reason,
// waste, maintenance and anything left unpaid.

import { GAME_UI } from '../../ui-config.js';
import { dayReport } from '../../day-report.js';
import { getCatalogEntry, getRole } from '../../business-registry.js';
import { el, section, infoDialog, fill } from '../ui-kit.js';
import { money } from './distress-ui.js';

const R = GAME_UI.strings.dayReport;
const STATUS = GAME_UI.strings.businesses.status;
const A = GAME_UI.art;

function note(box, text, warn = false) {
  box.append(el('div', warn ? 'mi-note mi-note-warn' : 'mi-note', text));
}

export function roleName(id, roleKey) {
  return getRole(getCatalogEntry(id), roleKey)?.title || roleKey;
}

// How busy a role was: '{role}: busy 23% of the open day, idle most of the day'.
export function staffText(id, w) {
  return fill(R.staffLine, { role: roleName(id, w.roleKey), pct: Math.round(w.share * 100), level: R.levels[w.level] });
}

function lostText(l) {
  const r = R.reasons[l.reason] || { label: l.reason };
  return r.hint ? fill(R.lostHint, { n: l.n, label: r.label, hint: r.hint }) : fill(R.lostLine, { n: l.n, label: r.label });
}

// The report's lines for one business, as text (also used by the checks).
export function businessLines(row) {
  const b = row.report;
  const out = [];
  out.push({ text: fill(R.takings, { revenue: money(b.revenueCents), cogs: money(b.cogsCents), gross: money(b.grossCents) }) });
  out.push({
    text: b.costLines.length
      ? fill(R.costs, { total: money(b.expensesCents), lines: b.costLines.map(c => fill(R.costLine[c.key], { amount: money(c.cents) })).join(', ') })
      : R.noCosts,
  });
  out.push({ text: fill(R.net, { net: money(b.netCents) }), warn: b.netCents < 0 });
  out.push({ text: fill(R.customers, { sales: b.sales, lost: b.lostSales }) });
  for (const l of b.lost) out.push({ text: lostText(l), warn: !!R.reasons[l.reason]?.hint });
  for (const w of b.staff) out.push({ text: staffText(row.id, w), warn: w.level !== 'steady' });
  if (b.wasteCents > 0) out.push({ text: fill(R.waste, { amount: money(b.wasteCents) }), warn: true });
  if (b.maintenanceCents > 0) out.push({ text: fill(R.maintenance, { amount: money(b.maintenanceCents) }) });
  if (b.unpaid) {
    if (b.unpaid.billsCents > 0) {
      out.push({ text: fill(R.unpaidBills, { amount: money(b.unpaid.billsCents), business: row.name, owed: money(b.unpaid.owedCents) }), warn: true });
    } else if (b.unpaid.owedCents > 0) {
      out.push({ text: fill(R.owed, { owed: money(b.unpaid.owedCents) }), warn: true });
    }
    if (b.unpaid.wagesUnpaid) out.push({ text: R.unpaidWages, warn: true });
  }
  return out;
}

export function openDayReport() {
  const r = dayReport();
  const body = el('div');
  if (!r) {
    note(body, R.none);
    infoDialog({ title: R.noneTitle, body, okLabel: R.close, art: A.cashStack });
    return;
  }
  note(body, fill(R.intro, { day: r.day }));
  for (const row of r.rows) {
    const status = STATUS[row.closedFor === 'arrears' ? 'closed_arrears' : row.status] || row.status;
    body.append(section(fill(R.status, { business: row.name, status })));
    for (const line of businessLines(row)) note(body, line.text, line.warn);
  }
  if (r.rows.length > 1) {
    body.append(section(R.allHeading));
    note(body, fill(R.totals, { revenue: money(r.totals.revenueCents), expenses: money(r.totals.expensesCents), net: money(r.totals.netCents) }), r.totals.netCents < 0);
  }
  note(body, fill(R.cash, { cash: money(r.cashCents) }));
  infoDialog({ title: fill(R.title, { day: r.day }), body, okLabel: R.close, art: A.cashStack });
}
