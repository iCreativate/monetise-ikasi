// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — More, Settings, Notifications, Help, About
// ═══════════════════════════════════════════════════════════════

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { toggleMusic, isPlaying } from '../../audio.js';
import { toggleSfx, isSfxEnabled, resumeAudioCtx } from '../../sfx.js';
import { setSpeed } from '../speed.js';
import { getNotices, unreadCount, markAllRead, clearNotices } from '../../notices.js';
import { el, icon, button, card, chip, section, toggleRow, segmented, setText, fill, confirmDialog } from '../ui-kit.js';
import { achievementCount } from '../../progress.js';
import { ACHIEVEMENTS } from '../../progress-config.js';
import { openPanel } from '../sheet.js';
import { getUiSettings, setUiSetting } from '../ui-settings.js';

const S = GAME_UI.strings;
const A = GAME_UI.art;

// ─── More ──────────────────────────────────────────────────
function menuCard(item, art, onClick) {
  const c = card({ art, title: item.title, sub: item.text, cls: 'mi-menu' });
  c.root.tabIndex = 0;
  c.root.setAttribute('role', 'button');
  c.tail.append(icon(A.forward, 'mi-menu-go'));
  c.root.addEventListener('click', onClick);
  c.root.addEventListener('keydown', (e) => { if (e.key === 'Enter') onClick(); });
  return c;
}

let more = null;

function mountMore(view) {
  const M = S.more.items;
  more = {};
  const notes = menuCard(M.notifications, A.noticeBell, () => openPanel('notifications', null, { push: true }));
  more.unread = chip('', 'bad');
  notes.tail.prepend(more.unread);
  const ach = menuCard(M.achievements, GAME_UI.achievementArt.gold, () => openPanel('achievements', null, { push: true }));
  more.achievements = ach.sub;
  view.append(
    menuCard(M.settings, A.gears, () => openPanel('settings', null, { push: true })).root,
    notes.root,
    ach.root,
    menuCard(M.save, A.chest, () => openPanel('save', null, { push: true })).root,
    menuCard(M.help, A.help, () => openPanel('help', null, { push: true })).root,
    menuCard(M.about, A.info, () => openPanel('about', null, { push: true })).root,
  );
}

function refreshMore() {
  if (!more) return;
  const n = unreadCount();
  more.unread.hidden = n === 0;
  setText(more.unread, n > 99 ? '99+' : n);
  setText(more.achievements, fill(S.more.items.achievements.text, { n: achievementCount(), total: ACHIEVEMENTS.length }));
}

export const morePanel = {
  id: 'more',
  title: S.more.title,
  subtitle: S.more.subtitle,
  icon: GAME_UI.nav.find(n => n.id === 'more').icon,
  mount: mountMore,
  refresh: refreshMore,
};

// ─── Settings ──────────────────────────────────────────────
let settings = null;

function mountSettings(view) {
  const T = S.settings;
  const rows = [
    toggleRow(T.music, { get: isPlaying, set: () => { resumeAudioCtx(); toggleMusic(); } }),
    toggleRow(T.sfx, { get: isSfxEnabled, set: () => toggleSfx() }),
    toggleRow(T.minimap, { get: () => getUiSettings().minimap, set: (v) => setUiSetting('minimap', v) }),
  ];
  const speed = segmented(GAME_UI.speeds.map(s => [s, S.speedLabels[s]]), {
    get: () => G.gameSpeed,
    set: (v) => setSpeed(v),
  });
  const size = segmented(Object.keys(GAME_UI.uiScales).map(k => [k, T.sizes[k]]), {
    get: () => getUiSettings().scale,
    set: (v) => setUiSetting('scale', v),
  });
  const graphics = segmented(Object.keys(T.graphicsModes).map(k => [k, T.graphicsModes[k]]), {
    get: () => getUiSettings().graphics,
    set: (v) => setUiSetting('graphics', v),
  });
  const restart = button(T.restart, {
    variant: 'red',
    onClick: async () => {
      const ok = await confirmDialog({ title: T.restartTitle, body: T.restartBody, confirmLabel: T.restartConfirm, tone: 'red', art: A.alert });
      if (ok) window.dispatchEvent(new Event('studio-tycoon-restart'));
    },
  });

  const box = el('div', 'mi-settings');
  for (const row of rows) box.append(row.root);
  const speedRow = el('div', 'mi-row mi-row-stack');
  speedRow.append(el('span', 'mi-row-label', T.speed), speed.root);
  const sizeRow = el('div', 'mi-row mi-row-stack');
  sizeRow.append(el('span', 'mi-row-label', T.textSize), size.root);
  const graphicsRow = el('div', 'mi-row mi-row-stack');
  graphicsRow.append(el('span', 'mi-row-label', T.graphics), graphics.root, el('span', 'mi-note', T.graphicsNote));
  box.append(speedRow, sizeRow, graphicsRow);
  view.append(box, restart);
  settings = { rows, speed, size, graphics };
}

export const settingsPanel = {
  id: 'settings',
  nav: 'more',
  title: S.settings.title,
  subtitle: S.settings.subtitle,
  icon: A.gears,
  mount: mountSettings,
  refresh() {
    if (!settings) return;
    for (const row of settings.rows) row.sync();
    settings.speed.sync();
    settings.size.sync();
    settings.graphics.sync();
  },
};

// ─── Notifications ─────────────────────────────────────────
const KIND_ART = { success: A.tick, warning: A.alert, danger: A.alert, info: A.info };
let notes = null;

function mountNotes(view) {
  const T = S.notifications;
  const actions = el('div', 'mi-actions');
  const read = button(T.markRead, { variant: 'cream', small: true, onClick: () => { markAllRead(); refreshNotes(true); } });
  const clear = button(T.clear, {
    variant: 'cream', small: true,
    onClick: async () => {
      if (await confirmDialog({ title: T.clearTitle, body: T.clearBody, confirmLabel: T.clear, tone: 'red' })) {
        clearNotices();
        refreshNotes(true);
      }
    },
  });
  actions.append(read, clear);
  const empty = el('div', 'mi-empty');
  empty.append(icon(A.noticeBell, 'mi-empty-art'), el('div', null, T.empty));
  const list = el('div', 'mi-notes');
  view.append(actions, empty, list);
  notes = { list, empty, read, clear, sig: '' };
}

function refreshNotes(force = false) {
  if (!notes) return;
  const items = getNotices();
  const seen = G.notices.seen;
  notes.read.disabled = unreadCount() === 0;
  const sig = `${items.length}:${items[items.length - 1]?.id || 0}`;
  if (!force && sig === notes.sig) return;
  notes.sig = sig;
  notes.empty.hidden = items.length > 0;
  notes.clear.disabled = items.length === 0;
  const rows = [];
  for (let i = items.length - 1; i >= 0; i--) {
    const n = items[i];
    const row = el('div', `mi-note-item kind-${n.kind}${n.id > seen ? ' unread' : ''}`);
    row.append(icon(KIND_ART[n.kind] || A.info, 'mi-note-ico'));
    const body = el('div', 'mi-note-body');
    body.append(el('div', 'mi-note-text', n.text), el('div', 'mi-note-day', fill(S.notifications.day, { day: n.day })));
    row.append(body);
    rows.push(row);
  }
  notes.list.replaceChildren(...rows);
}

export const notificationsPanel = {
  id: 'notifications',
  nav: 'more',
  title: S.notifications.title,
  subtitle: S.notifications.subtitle,
  icon: A.noticeBell,
  mount: mountNotes,
  // Opening the list counts as reading it; unread rows stay marked until the next open.
  show() { refreshNotes(true); markAllRead(); },
  refresh: () => refreshNotes(false),
};

// ─── Help and About ────────────────────────────────────────
export const helpPanel = {
  id: 'help',
  nav: 'more',
  title: S.help.title,
  subtitle: S.help.subtitle,
  icon: A.help,
  mount(view) {
    const list = el('ol', 'mi-steps');
    for (const step of S.help.steps) list.append(el('li', null, step));
    view.append(list);
  },
};

export const aboutPanel = {
  id: 'about',
  nav: 'more',
  title: S.about.title,
  subtitle: S.about.subtitle,
  icon: A.info,
  mount(view) {
    const brand = el('div', 'mi-about');
    brand.append(icon(GAME_UI.logo, 'mi-about-logo'));
    const text = el('div', 'mi-about-text');
    text.append(
      el('div', 'mi-card-title', S.brand),
      el('div', 'mi-card-sub', S.about.version),
    );
    brand.append(text);
    view.append(brand, section(S.about.title), el('p', 'mi-para', S.about.credits), el('p', 'mi-para mi-small', S.about.licence));
  },
};
