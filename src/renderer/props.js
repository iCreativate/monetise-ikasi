// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Interior prop sprites
//  Draws sprite-backed furniture (PROP_TYPES) from the exported
//  prop images. Returns false while an image is unavailable so the
//  caller can fall back to procedural drawing; never throws.
// ═══════════════════════════════════════════════════════════════

import { getCtx, toScreen } from '../engine.js';
import { TILE_H } from '../config.js';
import { PROP_TYPES, PROP_BASE_URL, PROP_REFERENCE_HEIGHT_PX, PROP_WALL_PUSH } from '../interior-config.js';
import { rotateOffset } from '../rotation.js';
import { spriteSmoothing } from '../ui/ui-settings.js';
import { trackLoad, trackImage } from '../loading.js';

let manifest = null;      // props.json once loaded
let manifestState = 'idle'; // idle | loading | ready | failed
const images = {};        // url -> { img, ok }

function loadManifest() {
  manifestState = 'loading';
  trackLoad(fetch(PROP_BASE_URL + 'props.json', { cache: 'no-cache' }))
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then(data => { manifest = data; manifestState = 'ready'; })
    .catch(err => { manifestState = 'failed'; console.warn('[props] manifest unavailable, using procedural furniture', err); });
}

function getImage(file) {
  const url = PROP_BASE_URL + file + (manifest.build ? '?v=' + manifest.build : '');
  let entry = images[url];
  if (!entry) {
    const img = new Image();
    entry = images[url] = { img, ok: false };
    img.decoding = 'async';
    img.onload = () => { entry.ok = true; };
    img.onerror = () => { console.warn('[props] image failed', url); };
    img.src = url;
    trackImage(img);
  }
  return entry.ok ? entry.img : null;
}

export function isPropType(type) {
  return !!PROP_TYPES[type];
}

export function getPropFallback(type) {
  return PROP_TYPES[type]?.fallback ?? null;
}

// Direction toward the back wall for a prop on a wall-edge tile, in world
// tiles. Room-local top/left are the back walls at every rotation.
function wallPush(f) {
  const room = f._room;
  if (!room) return { x: 0, y: 0 };
  const rot = room.rotation || 0;
  const origW = (rot === 1 || rot === 3) ? room.h : room.w;
  const origH = (rot === 1 || rot === 3) ? room.w : room.h;
  let lx = 0, ly = 0;
  if (f.lx === 0) lx = -PROP_WALL_PUSH;
  if (f.ly === 0) ly = -PROP_WALL_PUSH;
  if (!lx && !ly) return { x: 0, y: 0 };
  const o = rotateOffset(0, 0, origW, origH, rot);
  const p = rotateOffset(lx, ly, origW, origH, rot);
  return { x: p.lx - o.lx, y: p.ly - o.ly };
}

// Draw a prop at its tile. Ground anchor = the tile's centre (where agents'
// feet are drawn), so depth sorting by tile x+y lines up with people.
export function drawPropSprite(f, z) {
  if (manifestState === 'idle') loadManifest();
  if (manifestState !== 'ready') return false;
  const def = PROP_TYPES[f.type];
  const meta = def && manifest.props[f.type];
  if (!meta) return false;

  const targetH = def.height * PROP_REFERENCE_HEIGHT_PX * z;
  // The small copy is always loaded (cheap) and stands in while the full one loads.
  const smallImg = getImage(meta.imageSmall);
  const fullImg = targetH > meta.solidHeightSmall * 1.1 ? getImage(meta.image) : null;
  const img = fullImg || smallImg;
  if (!img) return false;
  const small = img === smallImg;
  const anchor = small ? meta.anchorSmall : meta.anchor;
  const scale = targetH / (small ? meta.solidHeightSmall : meta.solidHeight);

  const push = def.wall ? wallPush(f) : { x: 0, y: 0 };
  const s = toScreen(f.x + push.x, f.y + push.y);
  const gx = s.x + (def.dx || 0) * z;
  const gy = s.y + TILE_H * z * 0.18 - (def.lift || 0) * z;

  const ctx = getCtx();
  if (def.shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(gx, gy - 1 * z, img.width * scale * 0.42, 4.5 * z, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const prevQ = ctx.imageSmoothingQuality;
  ctx.imageSmoothingQuality = spriteSmoothing();
  ctx.drawImage(img, gx - anchor[0] * scale, gy - anchor[1] * scale, img.width * scale, img.height * scale);
  ctx.imageSmoothingQuality = prevQ;
  return true;
}
