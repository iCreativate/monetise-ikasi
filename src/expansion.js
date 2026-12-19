// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Buying expansion land
// ═══════════════════════════════════════════════════════════════
// Shared by the tap-on-land popup and the Build panel so both charge
// and lay paths the same way.

import { G } from './game.js';
import { purchaseExpansion, isExpansionAvailable } from './floorplan.js';
import { addCorridor, addCorridorLine } from './map.js';

export function buyExpansion(exp) {
  if (!exp || !isExpansionAvailable(exp)) return { ok: false, reason: 'unavailable' };
  if (G.money < exp.cost) return { ok: false, reason: 'cant_afford' };
  if (!purchaseExpansion(exp.id)) return { ok: false, reason: 'unavailable' };
  G.money -= exp.cost;

  // The plan's own paths, or a two-tile path through the middle of the land.
  if (exp.corridors) {
    for (const c of exp.corridors) addCorridorLine(...c);
  } else {
    const midY = exp.y + Math.floor(exp.h / 2);
    for (let x = exp.x; x < exp.x + exp.w; x++) {
      addCorridor(x, midY);
      addCorridor(x, midY - 1);
    }
  }
  G.uiDirty = true;
  return { ok: true };
}
