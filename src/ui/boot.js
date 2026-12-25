// ═══════════════════════════════════════════════════════════════
// BOOT — loading screen, then the Monetise iKasi splash
// ═══════════════════════════════════════════════════════════════
// The markup is in index.html (#mi-boot) so it shows from the first paint.
// Progress is the share of tracked files (src/loading.js) that have
// finished; the splash appears as soon as loading stops, with no minimum
// display time.

import { GAME_UI } from '../ui-config.js';
import { getLoadState, onLoadChange } from '../loading.js';

const S = GAME_UI.strings.boot;
const CFG = GAME_UI.boot;

let root = null;
let started = false;
let ready = false;
let shownPct = 0;
let msgIndex = 0;
let msgTimer = 0;
let failsafeTimer = 0;
let settleTimer = 0;
let stopListening = null;
let onPlay = null;

// onStart(): called once when the player taps Play/Continue, before the
// splash fades. hasSave switches the button label to Continue.
export function initBoot({ hasSave = false, onStart } = {}) {
  root = document.getElementById('mi-boot');
  if (!root) { onStart?.(); return; }
  onPlay = onStart;

  const tagline = document.getElementById('mi-tagline');
  if (tagline) tagline.textContent = GAME_UI.strings.tagline;
  const btn = document.getElementById('mi-play-btn');
  btn.textContent = hasSave ? S.continue : S.play;
  btn.addEventListener('click', start);

  setMessage();
  msgTimer = setInterval(() => { msgIndex = (msgIndex + 1) % S.messages.length; setMessage(); }, CFG.messageMs);
  stopListening = onLoadChange(update);
  failsafeTimer = setTimeout(showSplash, CFG.failsafeMs);
  update();
}

// Called once the game has set itself up. Two frames later the first world
// render has asked for its art, so "nothing pending" then means loaded.
export function markBootReady() {
  requestAnimationFrame(() => requestAnimationFrame(() => { ready = true; update(); }));
}

// Township runs: the welcome briefing and business picker are the upstream
// modals; this gives them the brand header, art and copy.
export function brandStartScreens() {
  const icon = document.getElementById('mission-icon');
  if (icon) {
    const img = new Image();
    img.src = CFG.briefingArt;
    img.alt = '';
    img.decoding = 'async';
    icon.replaceChildren(img);
  }
  const sub = document.getElementById('mission-subtitle');
  if (sub) sub.textContent = GAME_UI.strings.briefingSubtitle;
  const pt = document.getElementById('company-picker-title');
  if (pt) pt.textContent = GAME_UI.strings.picker.title;
  const ps = document.getElementById('company-picker-subtitle');
  if (ps) ps.textContent = GAME_UI.strings.picker.subtitle;
  const pb = document.getElementById('company-start-btn');
  if (pb) pb.textContent = GAME_UI.strings.picker.choose;
}

function update() {
  if (!root || root.dataset.state !== 'loading') return;
  const st = getLoadState();
  const pct = st.total ? Math.floor((st.done / st.total) * 100) : 0;
  setProgress(Math.max(shownPct, pct));
  clearTimeout(settleTimer);
  if (!ready || st.pending > 0) return;
  const wait = Math.max(0, CFG.settleMs - st.quietFor);
  settleTimer = setTimeout(() => {
    const again = getLoadState();
    if (again.pending === 0 && again.quietFor >= CFG.settleMs) showSplash();
    else update();
  }, wait);
}

function setProgress(pct) {
  shownPct = pct;
  const fill = document.getElementById('mi-loading-fill');
  if (fill) fill.style.width = pct + '%';
  document.getElementById('mi-loading-bar')?.setAttribute('aria-valuenow', String(pct));
  setMessage();
}

function setMessage() {
  const el = document.getElementById('mi-loading-msg');
  if (!el) return;
  const pct = S.progress.replace('{pct}', String(shownPct));
  el.innerHTML = `<b>${pct}</b> ${S.messages[msgIndex]}`;
}

function showSplash() {
  if (!root || root.dataset.state !== 'loading') return;
  clearInterval(msgTimer);
  clearTimeout(failsafeTimer);
  clearTimeout(settleTimer);
  stopListening?.();
  setProgress(100);
  const el = document.getElementById('mi-loading-msg');
  if (el) el.textContent = S.loadingDone;
  root.dataset.state = 'splash';
  const btn = document.getElementById('mi-play-btn');
  btn.disabled = false;
  btn.focus({ preventScroll: true });
}

function start() {
  if (started) return;
  started = true;
  onPlay?.();
  root.classList.add('is-leaving');
  const done = () => { root.hidden = true; };
  root.addEventListener('transitionend', done, { once: true });
  setTimeout(done, 900);
}
