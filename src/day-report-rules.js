// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — End-of-day report (rules)
// ═══════════════════════════════════════════════════════════════
// Pure: turns a business's closed day (ledger.yesterday, as booked by
// closeLedgerDay) into the figures the day report shows. Actual results
// only; estimates live in forecast.js.

import { COST_LINES } from './inventory.js';
import { WORKFORCE } from './business-config.js';

const n = (x) => (Number.isFinite(x) ? x : 0);

// How busy each staff role was while open (ledger.today.work or
// yesterday.work), least busy first: share 0-1 and level 'idle' (idle most
// of the day), 'steady' or 'stretched'. Roles with too little staff time
// to judge are left out.
export function workload(work, cfg = WORKFORCE.utilisation) {
  return Object.entries(work || {})
    .filter(([, w]) => n(w?.staffTicks) >= cfg.minTicks)
    .map(([roleKey, w]) => {
      const share = Math.max(0, Math.min(1, n(w.busyTicks) / w.staffTicks));
      const level = share < cfg.idleBelow ? 'idle' : share > cfg.stretchedAbove ? 'stretched' : 'steady';
      return { roleKey, share, level };
    })
    .sort((a, b) => a.share - b.share || a.roleKey.localeCompare(b.roleKey));
}

// One business's closed day. `y` is ledger.yesterday (null before its
// first close).
export function businessDayReport(y) {
  if (!y) return null;
  const costs = y.costs || {};
  const costLines = COST_LINES
    .filter(k => n(costs[k]) !== 0)
    .map(k => ({ key: k, cents: n(costs[k]) }));
  const lost = Object.entries(y.lostBy || {})
    .filter(([, c]) => n(c) > 0)
    .map(([reason, c]) => ({ reason, n: c }))
    .sort((a, b) => b.n - a.n || a.reason.localeCompare(b.reason));
  const u = y.unpaid;
  return {
    revenueCents: n(y.revenueCents),
    cogsCents: n(y.cogsCents),
    grossCents: n(y.grossCents),
    expensesCents: n(y.expensesCents),
    netCents: n(y.netCents),
    costLines,
    sales: n(y.sales),
    lostSales: n(y.lostSales),
    lost,
    wasteCents: n(y.wasteCents),
    maintenanceCents: n(costs.maintenanceCents),
    staff: workload(y.work),
    unpaid: u && (u.billsCents > 0 || u.owedCents > 0 || u.wagesUnpaid)
      ? { billsCents: n(u.billsCents), owedCents: n(u.owedCents), wagesUnpaid: u.wagesUnpaid === true }
      : null,
  };
}

// Sums across businesses (rows from businessDayReport; nulls skipped).
export function dayReportTotals(rows) {
  const out = { revenueCents: 0, expensesCents: 0, netCents: 0, sales: 0, lostSales: 0 };
  for (const r of rows) {
    if (!r) continue;
    for (const k in out) out[k] += r[k];
  }
  return out;
}
