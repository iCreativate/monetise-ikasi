// ═══════════════════════════════════════════════════════════════
//  BUSINESS TYCOON — Canvas Engine (camera, zoom, pan, coords)
// ═══════════════════════════════════════════════════════════════

import { TILE_W, TILE_H, MAP_W, MAP_H } from './config.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const MIN_ZOOM = 0.4, MAX_ZOOM = 2.5;
const TAP_SLOP = { mouse: 8, pen: 10, touch: 14 }; // px a press may move and still count as a click

let W, H;
let camX, camY;
let zoom = 1, targetZoom = 1;
let mouseX = 0, mouseY = 0;
let dragging = false, dragSX, dragSY, camSX, camSY;
let onClickCallback = null;
let buildDragCallbacks = null; // { shouldCapture, onDown, onMove, onUp }
const pointers = new Map();    // pointerId -> { x, y }
let tap = null;                // { id, x, y, slop } while a press can still become a click
let pinch = null;              // { dist, zoom, wx, wy } while two fingers are down
let lastPointerType = 'mouse';

export function getCanvas() { return canvas; }
export function getCtx() { return ctx; }
export function getSize() { return { W, H }; }
export function getZoom() { return zoom; }
export function getCam() { return { x: camX, y: camY }; }
export function getMouse() { return { x: mouseX, y: mouseY }; }
// Hover feedback only makes sense for a mouse or pen, not a finger.
export function isHoverPointer() { return lastPointerType !== 'touch'; }

export function setCam(x, y) { camX = x; camY = y; }
export function setClickHandler(fn) { onClickCallback = fn; }
export function setBuildDragCallbacks(cbs) { buildDragCallbacks = cbs; }

export function toScreen(tx, ty) {
  return {
    x: ((tx - ty) * (TILE_W / 2)) * zoom + camX,
    y: ((tx + ty) * (TILE_H / 2)) * zoom + camY,
  };
}

export function toTile(sx, sy) {
  const rx = (sx - camX) / zoom;
  const ry = (sy - camY) / zoom;
  return {
    tx: Math.floor((rx / (TILE_W / 2) + ry / (TILE_H / 2)) / 2),
    ty: Math.floor((ry / (TILE_H / 2) - rx / (TILE_W / 2)) / 2),
  };
}

export function smoothZoom() {
  zoom += (targetZoom - zoom) * 0.12;
}

// Centre the view on a tile at a given zoom (no smoothing).
export function centerOn(tx, ty, z = zoom) {
  zoom = targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
  camX = W / 2 - (tx - ty) * (TILE_W / 2) * zoom;
  camY = H / 2 - (tx + ty) * (TILE_H / 2) * zoom;
}

// Keep the middle of the screen over the map so the world can't be lost off-screen.
function clampCamera() {
  const pad = 4;
  const minX = -(MAP_H + pad) * (TILE_W / 2), maxX = (MAP_W + pad) * (TILE_W / 2);
  const minY = -pad * (TILE_H / 2), maxY = (MAP_W + MAP_H + pad) * (TILE_H / 2);
  const wx = (W / 2 - camX) / zoom, wy = (H / 2 - camY) / zoom;
  if (wx < minX) camX = W / 2 - minX * zoom;
  else if (wx > maxX) camX = W / 2 - maxX * zoom;
  if (wy < minY) camY = H / 2 - minY * zoom;
  else if (wy > maxY) camY = H / 2 - maxY * zoom;
}

function startPinch() {
  const [a, b] = [...pointers.values()];
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  pinch = {
    dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    zoom,
    wx: (cx - camX) / zoom,
    wy: (cy - camY) / zoom,
  };
}

function updatePinch() {
  const [a, b] = [...pointers.values()];
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  zoom = targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, pinch.zoom * d / pinch.dist));
  // The point under the fingers' midpoint stays under it (pinch also pans).
  camX = cx - pinch.wx * zoom;
  camY = cy - pinch.wy * zoom;
}

function resize() {
  W = canvas.width = window.innerWidth;
  H = canvas.height = window.innerHeight;
  if (!camX) { camX = W / 2 - 100; camY = 80; }
}

function initControls() {
  window.addEventListener('resize', resize);
  resize();

  let buildDragging = false;

  // Pointer Events cover mouse, pen and touch: one pointer pans (or build-drags),
  // a press that barely moves is a click, two touches pinch-zoom.
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Suppress the emulated mouse events a tap would otherwise fire on document.
    if (e.pointerType === 'touch') e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    lastPointerType = e.pointerType;
    mouseX = e.clientX; mouseY = e.clientY;

    if (pointers.size === 2) {
      if (buildDragging) { buildDragCallbacks?.onUp?.(); buildDragging = false; }
      dragging = false; tap = null;
      startPinch();
      return;
    }
    if (pointers.size > 2) return;

    if (buildDragCallbacks?.shouldCapture?.()) {
      buildDragging = true;
      buildDragCallbacks.onDown?.(e.clientX, e.clientY);
      return;
    }
    dragging = true;
    dragSX = e.clientX; dragSY = e.clientY;
    camSX = camX; camSY = camY;
    tap = { id: e.pointerId, x: e.clientX, y: e.clientY, slop: TAP_SLOP[e.pointerType] ?? 8 };
  });

  canvas.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId);
    if (p) { p.x = e.clientX; p.y = e.clientY; }
    else lastPointerType = e.pointerType;
    if (pointers.size <= 1) { mouseX = e.clientX; mouseY = e.clientY; }
    if (pinch && pointers.size >= 2) { updatePinch(); return; }
    if (tap && tap.id === e.pointerId &&
        (Math.abs(e.clientX - tap.x) > tap.slop || Math.abs(e.clientY - tap.y) > tap.slop)) {
      tap = null;
    }
    if (buildDragging) {
      buildDragCallbacks?.onMove?.(e.clientX, e.clientY);
      return;
    }
    if (dragging && p) {
      camX = camSX + (e.clientX - dragSX);
      camY = camSY + (e.clientY - dragSY);
    }
  });

  const endPointer = (e, cancelled) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);

    if (pinch) {
      if (pointers.size < 2) {
        pinch = null;
        // Continue panning with the remaining finger without a jump.
        const rest = pointers.values().next().value;
        if (rest) {
          dragging = true;
          dragSX = rest.x; dragSY = rest.y;
          camSX = camX; camSY = camY;
        } else {
          dragging = false;
        }
      }
      return;
    }
    if (buildDragging) {
      buildDragCallbacks?.onUp?.();
      buildDragging = false;
      return;
    }
    if (!cancelled && tap && tap.id === e.pointerId && onClickCallback) {
      mouseX = e.clientX; mouseY = e.clientY;
      onClickCallback(e.clientX, e.clientY);
    }
    tap = null;
    if (pointers.size === 0) dragging = false;
  };
  canvas.addEventListener('pointerup', e => endPointer(e, false));
  canvas.addEventListener('pointercancel', e => endPointer(e, true));
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // Arrow key panning
  const keysDown = new Set();
  window.addEventListener('keydown', e => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      keysDown.add(e.key);
    }
  });
  window.addEventListener('keyup', e => { keysDown.delete(e.key); });

  const PAN_SPEED = 6;
  function tickKeys() {
    if (keysDown.size > 0) {
      if (keysDown.has('ArrowUp'))    camY += PAN_SPEED;
      if (keysDown.has('ArrowDown'))  camY -= PAN_SPEED;
      if (keysDown.has('ArrowLeft'))  camX += PAN_SPEED;
      if (keysDown.has('ArrowRight')) camX -= PAN_SPEED;
    }
    if (W && camX !== undefined) clampCamera();
    requestAnimationFrame(tickKeys);
  }
  requestAnimationFrame(tickKeys);

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, targetZoom - e.deltaY * 0.001));
    const t = toTile(e.clientX, e.clientY);
    requestAnimationFrame(() => {
      const s = toScreen(t.tx, t.ty);
      camX += e.clientX - s.x;
      camY += e.clientY - s.y;
    });
  }, { passive: false });
}

export function initEngine() {
  initControls();
  return { canvas, ctx };
}
