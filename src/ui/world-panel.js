// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Township info card
//  Shows what a selected building, plot or landmark is, and its
//  ownership status. Read-only: no purchase or business actions.
// ═══════════════════════════════════════════════════════════════

import { getWorldInfo, selectWorld } from '../world.js';
import { getWorldSpriteUrl } from '../renderer/world.js';

const STATUS_ICON = {
  owned: 'assets/ui/controls/tick.png',
  available: 'assets/ui/controls/unlock.png',
  locked: 'assets/ui/controls/lock.png',
};

let el = null;
let shown = null; // { kind, id } on display

function ensureEl() {
  if (el) return el;
  el = document.createElement('div');
  el.id = 'world-panel';
  el.innerHTML = `
    <button class="wp-close" type="button" aria-label="Close">
      <img src="assets/ui/controls/close.png" alt="" onerror="this.replaceWith('✕')">
    </button>
    <div class="wp-art"><img alt=""></div>
    <div class="wp-body">
      <div class="wp-title"></div>
      <div class="wp-status"><img alt=""><span></span></div>
      <div class="wp-text"></div>
      <div class="wp-meta"></div>
    </div>
  `;
  el.querySelector('.wp-close').addEventListener('click', () => {
    selectWorld(null);
    hideWorldPanel();
  });
  document.body.appendChild(el);
  return el;
}

export function showWorldPanel(sel) {
  const info = getWorldInfo(sel);
  if (!info) { hideWorldPanel(); return; }
  const p = ensureEl();
  shown = { kind: sel.kind, id: sel.id };

  p.querySelector('.wp-title').textContent = info.title;
  p.querySelector('.wp-text').textContent = info.text;
  p.querySelector('.wp-meta').textContent = info.size || '';

  const status = p.querySelector('.wp-status');
  if (info.status) {
    status.style.display = '';
    status.className = 'wp-status ' + info.status;
    status.querySelector('img').src = STATUS_ICON[info.status];
    status.querySelector('span').textContent = info.statusLabel;
  } else {
    status.style.display = 'none';
  }

  const art = p.querySelector('.wp-art');
  const url = info.sprite ? getWorldSpriteUrl(info.sprite) : null;
  art.style.display = url ? '' : 'none';
  if (url) {
    const img = art.querySelector('img');
    img.src = url;
    img.classList.toggle('pale', info.status === 'locked' || info.status === 'available');
  }
  p.classList.add('visible');
}

// Re-render if the selection's status changed (e.g. a plot unlocked).
export function refreshWorldPanel() {
  if (shown && el?.classList.contains('visible')) showWorldPanel(shown);
}

export function hideWorldPanel() {
  shown = null;
  el?.classList.remove('visible');
}
