// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Side sheet that hosts every game panel
// ═══════════════════════════════════════════════════════════════
// One sheet, docked right so the township stays visible on the left.
// A panel registers { id, title, subtitle, icon, nav, mount, refresh,
// show }. mount() runs once on first open; refresh() runs on the
// throttled UI tick while the panel is visible; show(arg) runs on
// every open. Opening a panel from inside another pushes it so the
// header offers Back.

import { GAME_UI } from '../ui-config.js';
import { el, icon, iconButton, setText } from './ui-kit.js';

const panels = new Map();
const listeners = [];
let root = null;
let head = null;
let body = null;
let stack = [];

export function registerPanel(def) {
  panels.set(def.id, { def, view: null });
}

export function onSheetChange(fn) {
  listeners.push(fn);
}

export function initSheet() {
  root = el('aside', 'mi-root mi-sheet');
  root.id = 'mi-sheet';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-hidden', 'true');

  const bar = el('header', 'mi-sheet-head');
  const back = iconButton(GAME_UI.art.back, GAME_UI.strings.back, () => goBack(), 'mi-sheet-back');
  const art = el('div', 'mi-sheet-art');
  const titles = el('div', 'mi-sheet-titles');
  const title = el('h2', 'mi-sheet-title');
  const sub = el('div', 'mi-sheet-sub');
  titles.append(title, sub);
  const close = iconButton(GAME_UI.art.close, GAME_UI.strings.close, () => closeSheet(), 'mi-sheet-close');
  bar.append(back, art, titles, close);

  body = el('div', 'mi-sheet-body');
  root.append(bar, body);
  head = { back, art, title, sub, artSrc: null };
  document.body.append(root);
}

export function currentPanelId() {
  return stack.length ? stack[stack.length - 1].id : null;
}

export function currentPanelArg() {
  return stack.length ? stack[stack.length - 1].arg : null;
}

export function currentNavId() {
  const id = currentPanelId();
  if (!id) return null;
  const root0 = panels.get(stack[0].id);
  return root0?.def.nav || stack[0].id;
}

export function isSheetOpen() {
  return stack.length > 0;
}

function ensureView(entry) {
  if (entry.view) return entry.view;
  const view = el('div', 'mi-view');
  view.dataset.panel = entry.def.id;
  view.hidden = true;
  body.append(view);
  entry.def.mount(view);
  entry.view = view;
  return view;
}

function render() {
  const id = currentPanelId();
  for (const [pid, entry] of panels) {
    if (entry.view) entry.view.hidden = pid !== id;
  }
  const open = !!id;
  root.classList.toggle('open', open);
  root.setAttribute('aria-hidden', open ? 'false' : 'true');
  document.body.classList.toggle('mi-sheet-open', open);
  if (open) {
    const entry = panels.get(id);
    const top = stack[stack.length - 1];
    const d = entry.def;
    setText(head.title, typeof d.title === 'function' ? d.title(top.arg) : d.title);
    setText(head.sub, typeof d.subtitle === 'function' ? d.subtitle(top.arg) : (d.subtitle || ''));
    const art = typeof d.icon === 'function' ? d.icon(top.arg) : d.icon;
    if (art !== head.artSrc) {
      head.art.replaceChildren(icon(art));
      head.artSrc = art;
    }
    head.back.hidden = stack.length < 2;
  }
  for (const fn of listeners) fn(id);
}

// push=true keeps the current panel underneath (Back returns to it).
export function openPanel(id, arg = null, { push = false } = {}) {
  const entry = panels.get(id);
  if (!entry) return;
  const view = ensureView(entry);
  if (!push) stack = [];
  const top = stack[stack.length - 1];
  if (!top || top.id !== id) stack.push({ id, arg });
  else top.arg = arg;
  entry.def.show?.(arg);
  render();
  entry.def.refresh?.(arg);
  view.scrollTop = 0;
  body.scrollTop = 0;
}

export function togglePanel(id) {
  if (stack.length === 1 && currentPanelId() === id) closeSheet();
  else openPanel(id);
}

export function goBack() {
  if (stack.length < 2) { closeSheet(); return; }
  stack.pop();
  const top = stack[stack.length - 1];
  panels.get(top.id).def.show?.(top.arg);
  render();
  refreshSheet();
}

export function closeSheet() {
  if (!stack.length) return;
  const ids = stack.map(s => s.id);
  stack = [];
  for (const id of ids) panels.get(id)?.def.hide?.();
  render();
}

export function refreshSheet() {
  const top = stack[stack.length - 1];
  if (!top) return;
  panels.get(top.id)?.def.refresh?.(top.arg);
}
