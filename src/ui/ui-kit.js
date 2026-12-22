// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — UI kit: small DOM helpers shared by the game UI
// ═══════════════════════════════════════════════════════════════
// Panels build their DOM once and update text/attributes in place;
// rebuilding buttons on a refresh would swallow taps between frames.

import { sfxClick } from '../sfx.js';
import { GAME_UI } from '../ui-config.js';

const S = GAME_UI.strings;

export function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// Missing art hides itself instead of showing a broken image.
export function icon(src, cls = 'mi-ico', alt = '') {
  const i = document.createElement('img');
  i.className = cls;
  i.alt = alt;
  i.draggable = false;
  i.decoding = 'async';
  i.addEventListener('error', () => { i.style.visibility = 'hidden'; });
  if (src) i.src = src;
  return i;
}

export function setText(node, text) {
  const t = String(text ?? '');
  if (node.textContent !== t) node.textContent = t;
}

export function setClass(node, cls, on) {
  if (node.classList.contains(cls) !== !!on) node.classList.toggle(cls, !!on);
}

// variant: green | orange | blue | gold | cream | red | ghost
export function button(label, { variant = 'green', iconSrc = null, onClick = null, small = false, cls = '' } = {}) {
  const b = el('button', `mi-btn mi-btn-${variant}${small ? ' mi-btn-sm' : ''}${cls ? ' ' + cls : ''}`);
  b.type = 'button';
  if (iconSrc) b.append(icon(iconSrc, 'mi-btn-ico'));
  const span = el('span', 'mi-btn-label', label);
  b.append(span);
  b.setLabel = (t) => setText(span, t);
  if (onClick) {
    b.addEventListener('click', (e) => {
      if (b.disabled) return;
      sfxClick();
      onClick(e);
    });
  }
  return b;
}

export function iconButton(src, label, onClick, cls = '') {
  const b = el('button', `mi-icon-btn${cls ? ' ' + cls : ''}`);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.title = label;
  b.append(icon(src));
  b.addEventListener('click', (e) => { sfxClick(); onClick(e); });
  return b;
}

// tone: green | gold | blue | orange | red
export function progressBar(tone = 'green', cls = '') {
  const root = el('div', `mi-bar mi-bar-${tone}${cls ? ' ' + cls : ''}`);
  const fillEl = el('i');
  const label = el('span', 'mi-bar-label');
  root.append(fillEl, label);
  let last = -1;
  return {
    root,
    set(fraction, text = '') {
      const f = Math.max(0, Math.min(1, fraction || 0));
      if (Math.abs(f - last) > 0.001) { fillEl.style.width = `${(f * 100).toFixed(1)}%`; last = f; }
      setText(label, text);
    },
    tone(t) {
      for (const c of [...root.classList]) if (c.startsWith('mi-bar-') && c !== 'mi-bar-label') root.classList.remove(c);
      root.classList.add(`mi-bar-${t}`);
    },
  };
}

export function chip(text = '', tone = 'neutral') {
  const c = el('span', `mi-chip-tag mi-tag-${tone}`, text);
  c.setTone = (t) => { c.className = `mi-chip-tag mi-tag-${t}`; };
  return c;
}

export function section(title) {
  return el('div', 'mi-section', title);
}

// A card row: art on the left, title/subtitle, optional trailing node.
export function card({ art = null, title = '', sub = '', cls = '' } = {}) {
  const root = el('div', `mi-card${cls ? ' ' + cls : ''}`);
  const artBox = el('div', 'mi-card-art');
  if (art) artBox.append(icon(art));
  const body = el('div', 'mi-card-body');
  const t = el('div', 'mi-card-title', title);
  const s = el('div', 'mi-card-sub', sub);
  body.append(t, s);
  const tail = el('div', 'mi-card-tail');
  root.append(artBox, body, tail);
  return { root, art: artBox, body, title: t, sub: s, tail };
}

export function statGrid(items) {
  const grid = el('div', 'mi-stats');
  const refs = {};
  for (const [key, label, art] of items) {
    const cell = el('div', 'mi-stat');
    if (art) cell.append(icon(art, 'mi-stat-ico'));
    const box = el('div', 'mi-stat-box');
    const v = el('div', 'mi-stat-val', '–');
    box.append(v, el('div', 'mi-stat-label', label));
    cell.append(box);
    grid.append(cell);
    refs[key] = v;
  }
  return { root: grid, refs };
}

export function keyValueList(rows) {
  const list = el('div', 'mi-kv');
  const refs = {};
  for (const [key, label] of rows) {
    const row = el('div', 'mi-kv-row');
    const v = el('span', 'mi-kv-val');
    row.append(el('span', 'mi-kv-label', label), v);
    list.append(row);
    refs[key] = v;
  }
  return { root: list, refs };
}

export function toggleRow(label, { get, set }) {
  const row = el('div', 'mi-row');
  row.append(el('span', 'mi-row-label', label));
  const sw = el('button', 'mi-switch');
  sw.type = 'button';
  sw.setAttribute('role', 'switch');
  sw.append(el('i'));
  const sync = () => {
    const on = !!get();
    setClass(sw, 'on', on);
    sw.setAttribute('aria-checked', on ? 'true' : 'false');
    sw.setAttribute('aria-label', `${label}: ${on ? S.settings.on : S.settings.off}`);
  };
  sw.addEventListener('click', () => { sfxClick(); set(!get()); sync(); });
  row.append(sw);
  sync();
  return { root: row, sync };
}

export function segmented(options, { get, set }) {
  const root = el('div', 'mi-seg');
  const btns = options.map(([value, label]) => {
    const b = el('button', 'mi-seg-btn', label);
    b.type = 'button';
    b.addEventListener('click', () => { sfxClick(); set(value); sync(); });
    root.append(b);
    return [value, b];
  });
  const sync = () => {
    const cur = get();
    for (const [value, b] of btns) setClass(b, 'active', value === cur);
  };
  sync();
  return { root, sync };
}

export function stepper({ min = 1, max = 99, value = 1, onChange, format = null }) {
  const root = el('div', 'mi-stepper');
  const minus = el('button', 'mi-step-btn');
  minus.type = 'button';
  minus.setAttribute('aria-label', '−');
  minus.append(icon(GAME_UI.art.minus));
  const val = el('div', 'mi-step-val');
  const plus = el('button', 'mi-step-btn');
  plus.type = 'button';
  plus.setAttribute('aria-label', '+');
  plus.append(icon(GAME_UI.art.plus));
  root.append(minus, val, plus);
  const state = { min, max, value };
  const sync = () => {
    setText(val, format ? format(state.value) : state.value);
    minus.disabled = state.value <= state.min;
    plus.disabled = state.value >= state.max;
  };
  const setValue = (v, notify = true) => {
    const n = Math.max(state.min, Math.min(state.max, Math.round(v)));
    state.value = n;
    sync();
    if (notify) onChange?.(n);
  };
  minus.addEventListener('click', () => { sfxClick(); setValue(state.value - 1); });
  plus.addEventListener('click', () => { sfxClick(); setValue(state.value + 1); });
  sync();
  return {
    root,
    get value() { return state.value; },
    setValue,
    setRange(lo, hi) {
      state.min = lo; state.max = Math.max(lo, hi);
      setValue(state.value, false);
    },
  };
}

// A "not built yet" block: clearly labelled, never interactive.
export function devPlaceholder(title, text, art = null) {
  const root = el('div', 'mi-dev');
  if (art) root.append(icon(art, 'mi-dev-art'));
  const body = el('div', 'mi-dev-body');
  const head = el('div', 'mi-dev-head');
  head.append(el('span', 'mi-dev-title', title), chip(S.inDevelopment, 'dev'));
  body.append(head, el('div', 'mi-dev-text', text || S.inDevelopmentNote));
  root.append(body);
  return root;
}

// ─── Confirmation dialog ───────────────────────────────────
let dialogResolve = null;

export function isDialogOpen() {
  return !!dialogResolve;
}

export function closeDialog(result = false) {
  const scrim = document.getElementById('mi-dialog');
  if (scrim) scrim.remove();
  const r = dialogResolve;
  dialogResolve = null;
  r?.(result);
}

// Resolves true on confirm, false on cancel / tap outside / Escape.
export function confirmDialog({ title, body, confirmLabel = S.confirm, cancelLabel = S.cancel, tone = 'green', art = null }) {
  if (dialogResolve) closeDialog(false);
  return new Promise(resolve => {
    dialogResolve = resolve;
    const scrim = el('div', 'mi-root mi-dialog-scrim');
    scrim.id = 'mi-dialog';
    const box = el('div', 'mi-dialog');
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    const head = el('div', 'mi-dialog-head');
    if (art) head.append(icon(art, 'mi-dialog-art'));
    head.append(el('div', 'mi-dialog-title', title));
    const text = el('div', 'mi-dialog-body');
    if (body instanceof Node) text.append(body);
    else text.textContent = body;
    const actions = el('div', 'mi-dialog-actions');
    const info = cancelLabel === null;
    if (!info) actions.append(button(cancelLabel, { variant: 'cream', onClick: () => closeDialog(false) }));
    const ok = button(confirmLabel, { variant: tone, onClick: () => closeDialog(true) });
    actions.append(ok);
    box.append(head, text, actions);
    scrim.append(box);
    scrim.addEventListener('click', (e) => { if (e.target === scrim) closeDialog(info); });
    document.body.append(scrim);
    ok.focus({ preventScroll: true });
  });
}

// One-button notice; `body` may be text or a DOM node. Resolves when dismissed.
export function infoDialog({ title, body, okLabel, art = null, tone = 'green' }) {
  return confirmDialog({ title, body, confirmLabel: okLabel, cancelLabel: null, tone, art });
}
