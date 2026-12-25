// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — End-of-day report
// ═══════════════════════════════════════════════════════════════
// Gathers every owned business's last closed day into one report
// (rules in day-report-rules.js) and announces it at the day close.

import { G } from './game.js';
import { GAME_UI } from './ui-config.js';
import { getCatalogEntry } from './business-registry.js';
import { ownedBusinessIds, getBusinessRecord, ledgerFor } from './empire.js';
import { businessDayReport, dayReportTotals } from './day-report-rules.js';
import { toCents, fromCents } from './inventory.js';
import { formatMoney } from './format.js';
import { showToast } from './ui/toast.js';

const R = () => GAME_UI.strings.dayReport;
const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

// The last closed day for every owned business, or null before any close.
// Every ledger closes at each day close, so they all describe day G.day - 1.
export function dayReport() {
  const rows = [];
  for (const id of ownedBusinessIds()) {
    const report = businessDayReport(ledgerFor(id)?.yesterday);
    if (!report) continue;
    const rec = getBusinessRecord(id);
    rows.push({ id, name: getCatalogEntry(id)?.name || id, status: rec?.status, closedFor: rec?.closedFor || null, report });
  }
  if (rows.length === 0) return null;
  return {
    day: G.day - 1,
    rows,
    totals: dayReportTotals(rows.map(r => r.report)),
    cashCents: toCents(G.money),
  };
}

export function announceDayReport() {
  const r = dayReport();
  if (!r) return;
  const net = r.totals.netCents;
  showToast(fill(R().toast, { day: r.day, net: formatMoney(fromCents(net), { cents: net % 100 !== 0 }) }), {
    kind: net >= 0 ? 'info' : 'warning',
  });
}
