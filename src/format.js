// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Shared display formatting
// ═══════════════════════════════════════════════════════════════

import { CURRENCY_SYMBOL } from './config.js';

export function formatMoney(amount) {
  const n = Math.round(amount);
  const sign = n < 0 ? '-' : '';
  return `${sign}${CURRENCY_SYMBOL}${Math.abs(n).toLocaleString()}`;
}
