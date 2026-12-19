// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Notification log
// ═══════════════════════════════════════════════════════════════
// Every toast is also kept in G.notices (plain data) so the player can
// read what they missed. Ids only grow; anything above `seen` is unread.

import { G } from './game.js';
import { GAME_UI } from './ui-config.js';
import { onToast } from './ui/toast.js';

export function initNotices() {
  onToast((text, kind) => pushNotice(text, kind));
}

export function pushNotice(text, kind = 'info') {
  if (!text) return;
  const N = G.notices;
  N.items.push({ id: N.nextId++, text, kind, day: G.day });
  const extra = N.items.length - GAME_UI.notificationsMax;
  if (extra > 0) N.items.splice(0, extra);
}

export function getNotices() {
  return G.notices.items;
}

export function unreadCount() {
  const N = G.notices;
  let n = 0;
  for (const item of N.items) if (item.id > N.seen) n++;
  return n;
}

export function markAllRead() {
  const N = G.notices;
  N.seen = N.nextId - 1;
}

export function clearNotices() {
  const N = G.notices;
  N.items = [];
  N.seen = N.nextId - 1;
}
