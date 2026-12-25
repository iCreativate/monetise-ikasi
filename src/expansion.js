// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Buying expansion land
// ═══════════════════════════════════════════════════════════════
// Shared by the tap-on-land popup and the Build panel so both charge
// and lay paths the same way. Loading a save applies owned land without
// charging for it again.

import { G } from './game.js';
import { purchaseExpansion, isExpansionAvailable, getAllExpansions } from './floorplan.js';
import { addCorridor, addCorridorLine } from './map.js';
import { requestSave } from './save-events.js';

// Marks the land owned and lays its paths. No money changes hands.
export function applyExpansion(exp) {
  if (!exp || !isExpansionAvailable(exp)) return false;
  if (!purchaseExpansion(exp.id)) return false;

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
  return true;
}

export function buyExpansion(exp) {
  if (!exp || !isExpansionAvailable(exp)) return { ok: false, reason: 'unavailable' };
  if (G.money < exp.cost) return { ok: false, reason: 'cant_afford' };
  if (!applyExpansion(exp)) return { ok: false, reason: 'unavailable' };
  G.money -= exp.cost;
  requestSave('expansion');
  return { ok: true };
}

// Saved land, in the order it was bought (a later plot can require an earlier one).
export function restoreExpansions(ids) {
  const all = getAllExpansions();
  for (const id of ids) applyExpansion(all.find(e => e.id === id));
}
