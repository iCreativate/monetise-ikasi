// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Save requests
// ═══════════════════════════════════════════════════════════════
// Gameplay modules call requestSave() after something worth keeping
// (a purchase, a claimed reward, a closed day). src/save.js decides when
// to write. Kept separate so gameplay code never imports storage code.

let handler = null;

export function onSaveRequest(fn) {
  handler = fn;
}

export function requestSave(reason) {
  if (handler) handler(reason);
}
