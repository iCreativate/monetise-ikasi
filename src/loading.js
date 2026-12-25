// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Load tracking for the loading screen
// ═══════════════════════════════════════════════════════════════
// Asset loaders report each manifest fetch and image here, so the loading
// screen shows real progress. Assets load lazily the first time the
// renderer asks for them, so the total grows while the opening view is
// drawn; progress is finished loads over loads requested so far.

const state = { total: 0, done: 0, lastChange: 0 };
const listeners = new Set();

function now() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function changed() {
  state.lastChange = now();
  for (const fn of listeners) fn(state);
}

// Counts a promise until it settles; failures count as finished (fail soft).
export function trackLoad(promise) {
  state.total++;
  changed();
  Promise.resolve(promise).then(finish, finish);
  return promise;
}

function finish() {
  state.done++;
  changed();
}

export function trackImage(img) {
  if (!img || (img.complete && img.naturalWidth > 0)) return img;
  trackLoad(new Promise(resolve => {
    img.addEventListener('load', resolve, { once: true });
    img.addEventListener('error', resolve, { once: true });
  }));
  return img;
}

export function getLoadState() {
  return { total: state.total, done: state.done, pending: state.total - state.done, quietFor: now() - state.lastChange };
}

export function onLoadChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
