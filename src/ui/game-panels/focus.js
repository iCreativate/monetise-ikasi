// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — "Show me on the map" for panels
// ═══════════════════════════════════════════════════════════════

import { centerOn } from '../../engine.js';
import { selectWorld } from '../../world.js';
import { closeSheet } from '../sheet.js';

// Closes the sheet so the target is not hidden behind it.
export function focusTiles(rect, select = true) {
  if (!rect) return;
  closeSheet();
  if (select && rect.id) selectWorld({ kind: 'plot', id: rect.id });
  centerOn(rect.x + rect.w / 2, rect.y + rect.h / 2);
}

export function focusPoint(x, y) {
  closeSheet();
  centerOn(x, y);
}
