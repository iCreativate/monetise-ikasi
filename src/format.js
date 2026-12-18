// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Shared display formatting
// ═══════════════════════════════════════════════════════════════

import { CURRENCY_SYMBOL } from './config.js';

// Grouping is pinned to en-US ("R1,250.00") so the device locale can't
// switch separators to spaces or decimal commas.
const WHOLE = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const CENTS = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatMoney(amount, { cents = false } = {}) {
  const n = cents ? Math.round(amount * 100) / 100 : Math.round(amount);
  const sign = n < 0 ? '-' : '';
  return `${sign}${CURRENCY_SYMBOL}${(cents ? CENTS : WHOLE).format(Math.abs(n))}`;
}
