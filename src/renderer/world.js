// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Township world renderer
//  Ground (one cached top-down image drawn through an isometric
//  transform), yard paths, plot overlays and badges, building and
//  street-prop sprites. Buildings are cut into one vertical strip
//  per isometric column so each strip depth-sorts with the people
//  and props in that column. Missing images are skipped, never fatal.
// ═══════════════════════════════════════════════════════════════

import { TILE_W, TILE_H, MAP_W, MAP_H } from '../config.js';
import { CHARACTER_HEIGHT_PX } from '../character-config.js';
import { getCtx, getSize, getZoom, getCam, toScreen } from '../engine.js';
import { getTileMap } from '../map.js';
import { TOWNSHIP_WORLD as T } from '../world-config.js';
import { spriteSmoothing } from '../ui/ui-settings.js';
import { trackLoad, trackImage } from '../loading.js';
import { G } from '../game.js';
import { isTownshipEnabled, isRoadTile, getPlotStatus, worldObjectAtTile, getWorldRect, getPremisesRoom } from '../world.js';
import { isSceneRoom } from './scene.js';
import { upgradeReadyPlots } from '../milestones.js';
import { GAME_UI } from '../ui-config.js';

const HW = TILE_W / 2, HH = TILE_H / 2;
const STATUS_ICON_URL = {
  owned: 'assets/ui/controls/tick.png',
  available: 'assets/ui/controls/unlock.png',
  locked: 'assets/ui/controls/lock.png',
};
const UPGRADE_ICON_URL = GAME_UI.art.upgrade;
const PLOT_STYLE = {
  owned:     { fill: null,                     stroke: 'rgba(110,210,130,0.75)', dash: [],     pill: 'rgba(30,70,40,0.88)' },
  available: { fill: 'rgba(240,180,80,0.10)',  stroke: 'rgba(240,180,80,0.85)',  dash: [7, 5], pill: 'rgba(80,55,20,0.88)' },
  locked:    { fill: 'rgba(20,16,20,0.22)',    stroke: 'rgba(170,160,150,0.6)',  dash: [3, 5], pill: 'rgba(40,36,40,0.88)' },
};

let manifest = null;
let manifestState = 'idle'; // idle | loading | ready | failed
const images = {};          // url -> { img, ok, failed }
const derived = {};         // cache key -> canvas (flipped / pale-preview copies)

let ground = null;          // cached top-down ground canvas
let groundState = 'idle';   // idle | loading | ready | failed
let pathPattern = null;
const lastGeom = new Map(); // building id -> screen geometry from the last frame (hit-testing)

// ─── Loading ──────────────────────────────────────────────────

function loadManifest() {
  manifestState = 'loading';
  trackLoad(fetch(T.baseUrl + 'township.json', { cache: 'no-cache' }))
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then(data => { manifest = data; manifestState = 'ready'; })
    .catch(err => { manifestState = 'failed'; console.warn('[world] township.json unavailable; buildings and props hidden', err); });
}

function imageEntry(url) {
  let e = images[url];
  if (!e) {
    const img = new Image();
    e = images[url] = { img, ok: false, failed: false };
    img.decoding = 'async';
    img.onload = () => { e.ok = true; };
    img.onerror = () => { e.failed = true; console.warn('[world] image failed', url); };
    img.src = url;
    trackImage(img);
  }
  return e;
}

function getImage(url) {
  const e = imageEntry(url);
  return e.ok ? e.img : null;
}

function assetUrl(file) {
  return T.baseUrl + file + (manifest.build ? '?v=' + manifest.build : '');
}

// Mirrored or pale (greyscale, lightened) copies, built once per image.
function variant(img, key, flip, pale) {
  if (!flip && !pale) return img;
  const k = key + (flip ? '|f' : '') + (pale ? '|p' : '');
  let c = derived[k];
  if (!c) {
    c = derived[k] = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    if (flip) { g.translate(img.width, 0); g.scale(-1, 1); }
    if (pale) g.filter = 'grayscale(0.85) brightness(1.15) contrast(0.8)';
    g.drawImage(img, 0, 0);
  }
  return c;
}

// ─── Ground ───────────────────────────────────────────────────

function groundTileNames() {
  const names = new Set([T.groundBase, T.pathTile]);
  for (const r of T.roads) r.tiles.forEach(t => names.add(t));
  for (const c of T.crossings) names.add(c.tile);
  for (const p of T.groundPatches) names.add(p.tile);
  return [...names];
}

function groundUrl(name) {
  return T.groundUrl + name + '.png';
}

function ensureGround() {
  if (groundState === 'ready' || groundState === 'failed') return;
  const names = groundTileNames();
  groundState = 'loading';
  let ready = true;
  for (const n of names) {
    const e = imageEntry(groundUrl(n));
    if (e.failed) { groundState = 'failed'; console.warn('[world] ground tiles missing; using plain floor'); return; }
    if (!e.ok) ready = false;
  }
  if (ready) buildGround();
}

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return (h ^ (h >>> 16)) >>> 0;
}

function buildGround() {
  const M = T.margin, P = T.groundPxPerTile, B = T.blockSize;
  const c = document.createElement('canvas');
  c.width = (MAP_W + 2 * M) * P;
  c.height = (MAP_H + 2 * M) * P;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  const tile = n => images[groundUrl(n)].img;

  // Blocks overlap by a pixel so no hairline seams show between them.
  const block = (img, tx, ty, rot = 0, flip = false) => {
    const size = B * P;
    g.save();
    g.translate((tx + M) * P + size / 2, (ty + M) * P + size / 2);
    g.rotate(rot * Math.PI / 2);
    if (flip) g.scale(-1, 1);
    g.drawImage(img, -size / 2 - 0.5, -size / 2 - 0.5, size + 1, size + 1);
    g.restore();
  };

  const start = Math.floor(-M / B) * B;
  const base = tile(T.groundBase);
  const crops = T.groundBaseCrops;
  for (let ty = -M; ty < MAP_H + M; ty++) {
    for (let tx = -M; tx < MAP_W + M; tx++) {
      const h = hash2(tx, ty);
      const [cx, cy, cw, ch] = crops[h % crops.length];
      g.save();
      g.translate((tx + M + 0.5) * P, (ty + M + 0.5) * P);
      g.rotate(((h >> 4) & 3) * Math.PI / 2);
      if ((h >> 6) & 1) g.scale(-1, 1);
      g.drawImage(base, cx, cy, cw, ch, -P / 2 - 0.5, -P / 2 - 0.5, P + 1, P + 1);
      g.restore();
    }
  }

  const crossingAt = new Set(T.crossings.map(k => k.x + ',' + k.y));
  for (const r of T.roads) {
    const len = r.axis === 'x' ? MAP_W : MAP_H;
    let i = 0;
    for (let a = start; a < len + M; a += B, i++) {
      const tx = r.axis === 'x' ? a : r.at;
      const ty = r.axis === 'x' ? r.at : a;
      if (crossingAt.has(tx + ',' + ty)) continue;
      block(tile(r.tiles[i % r.tiles.length]), tx, ty, r.axis === 'x' ? 0 : 1);
    }
  }
  for (const k of T.crossings) block(tile(k.tile), k.x, k.y, k.rot || 0);
  for (const p of T.groundPatches) block(tile(p.tile), p.x, p.y, p.rot || 0);

  // Yard-path paving: centre third of the paving tile, one tile per repeat.
  const src = tile(T.pathTile);
  const pc = document.createElement('canvas');
  pc.width = pc.height = P;
  const pg = pc.getContext('2d');
  pg.imageSmoothingQuality = 'high';
  pg.drawImage(src, src.width / 3, src.height / 3, src.width / 3, src.height / 3, 0, 0, P, P);
  pathPattern = getCtx().createPattern(pc, 'repeat');

  ground = c;
  groundState = 'ready';
}

// Screen transform for ground-canvas pixels (top-down) → isometric screen.
function setGroundTransform(ctx) {
  const z = getZoom(), cam = getCam();
  const M = T.margin, P = T.groundPxPerTile;
  const a = HW * z / P, b = HH * z / P;
  ctx.setTransform(a, b, -a, b, cam.x, cam.y - (2 * M + 1) * HH * z);
}

export function isWorldGroundReady() {
  return isTownshipEnabled() && groundState === 'ready';
}

function diamondPath(ctx, s, tw, th) {
  ctx.moveTo(s.x, s.y - th / 2);
  ctx.lineTo(s.x + tw / 2, s.y);
  ctx.lineTo(s.x, s.y + th / 2);
  ctx.lineTo(s.x - tw / 2, s.y);
  ctx.closePath();
}

// Ground + yard paths. Drawn before the floor; roads come from the ground image.
export function drawWorldGround() {
  if (!isTownshipEnabled()) return;
  ensureGround();
  if (groundState !== 'ready') return;
  const ctx = getCtx();
  ctx.save();
  setGroundTransform(ctx);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = spriteSmoothing() === 'low' ? 'low' : 'medium';
  ctx.drawImage(ground, 0, 0);
  ctx.restore();

  // Non-road corridor tiles (yard paths) get paving clipped to their diamonds.
  const tileMap = getTileMap();
  const z = getZoom();
  const { W, H } = getSize();
  const tw = TILE_W * z + 1, th = TILE_H * z + 0.5;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  ctx.save();
  ctx.beginPath();
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (tileMap[y][x] !== 1 || isRoadTile(x, y)) continue;
      const s = toScreen(x, y);
      if (s.x < -tw || s.x > W + tw || s.y < -th || s.y > H + th) continue;
      diamondPath(ctx, s, tw, th);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  if (minX <= maxX) {
    ctx.clip();
    setGroundTransform(ctx);
    ctx.fillStyle = pathPattern;
    const M = T.margin, P = T.groundPxPerTile;
    ctx.fillRect((minX + M - 1) * P, (minY + M - 1) * P, (maxX - minX + 3) * P, (maxY - minY + 3) * P);
  }
  ctx.restore();
}

// ─── Plots and selection (ground level) ──────────────────────

function rectCorners(r) {
  return [
    toScreen(r.x - 0.5, r.y - 0.5),
    toScreen(r.x + r.w - 0.5, r.y - 0.5),
    toScreen(r.x + r.w - 0.5, r.y + r.h - 0.5),
    toScreen(r.x - 0.5, r.y + r.h - 0.5),
  ];
}

function tracePoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function sameSel(a, kind, id) {
  return !!a && a.kind === kind && a.id === id;
}

// Plot fills and outlines, plus the outline of the hovered / selected object.
export function drawWorldPlots() {
  if (!isTownshipEnabled()) return;
  const ctx = getCtx();
  const z = getZoom();
  const pulse = 0.75 + 0.25 * Math.sin(Date.now() / 600);
  ctx.save();
  for (const p of T.plots) {
    const st = getPlotStatus(p.id);
    const style = PLOT_STYLE[st];
    const pts = rectCorners(p);
    tracePoly(ctx, pts);
    if (style.fill) {
      ctx.fillStyle = style.fill;
      ctx.globalAlpha = st === 'available' ? pulse : 1;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.setLineDash(style.dash.map(d => d * Math.max(0.6, z)));
    ctx.lineWidth = Math.max(1, 1.6 * z);
    ctx.strokeStyle = style.stroke;
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const hov = G._hoveredWorld;
  const sel = G.world.selected;
  for (const [target, strong] of [[hov, false], [sel, true]]) {
    if (!target || (!strong && sel && sameSel(sel, target.kind, target.id))) continue;
    const r = getWorldRect(target);
    if (!r) continue;
    tracePoly(ctx, rectCorners(r));
    ctx.fillStyle = strong ? 'rgba(255,240,200,0.14)' : 'rgba(255,240,200,0.07)';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, (strong ? 2.6 : 1.6) * z);
    ctx.strokeStyle = strong ? 'rgba(255,245,215,0.95)' : 'rgba(255,245,215,0.55)';
    ctx.stroke();
  }
  ctx.restore();
}

// ─── Buildings and props (depth-sorted) ──────────────────────

function buildingGeom(b, z, cam) {
  const meta = manifest.buildings[b.sprite];
  if (!meta) return null;
  const fit = T.buildingFit[b.sprite] || 1;
  const span = (b.w + b.h) * HW * z * fit;
  const fullW = meta.size[0] * span / (meta.right - meta.left);
  const wantSmall = fullW <= meta.sizeSmall[0] * 1.15;

  const smallImg = getImage(assetUrl(meta.imageSmall));
  const fullImg = wantSmall ? null : getImage(assetUrl(meta.image));
  const img = fullImg || smallImg;
  if (!img) return null;
  const small = img === smallImg;
  const [iw, ih] = small ? meta.sizeSmall : meta.size;
  let L = small ? meta.leftSmall : meta.left;
  let R = small ? meta.rightSmall : meta.right;
  const baseY = (small ? meta.baseSmall : meta.base)[1];
  if (b.flip) { const l = iw - R; R = iw - L; L = l; }

  const pale = !!b.plot && getPlotStatus(b.plot) !== 'owned';
  const src = variant(img, img.src, !!b.flip, pale);
  const s = span / (R - L);
  const bottom = toScreen(b.x + b.w - 0.5, b.y + b.h - 0.5);
  const lx = bottom.x - b.w * HW * z;
  const rx = bottom.x + b.h * HW * z;
  return {
    src, s, iw, ih, pale,
    dx: lx - L * s, dy: bottom.y - baseY * s, dw: iw * s, dh: ih * s,
    lx, rx, bx: bottom.x, by: bottom.y,
    ly: bottom.y - b.w * HH * z, ry: bottom.y - b.h * HH * z,
    camX: cam.x,
  };
}

// Adds world sprites to the frame's depth-sorted list.
export function pushWorldRenderables(list) {
  lastGeom.clear();
  if (!isTownshipEnabled()) return;
  if (manifestState === 'idle') loadManifest();
  if (manifestState !== 'ready') return;
  const z = getZoom(), cam = getCam();
  const { W, H } = getSize();
  const colW = HW * z;

  for (const b of T.buildings) {
    // Once the business owns its premises, the room is drawn instead: its
    // scene, or a procedural room when the business has no scene art. A
    // scene room keeps the building until its pictures have loaded.
    const own = b.premisesOf && getPremisesRoom(b.premisesOf);
    if (own && (!own.type?.scene || isSceneRoom(own))) { lastGeom.delete(b.id); continue; }
    const g = buildingGeom(b, z, cam);
    if (!g) continue;
    if (g.dx + g.dw < 0 || g.dx > W || g.dy + g.dh < 0 || g.dy > H) continue;
    lastGeom.set(b.id, g);
    const kMin = b.x - (b.y + b.h - 1);
    const kMax = (b.x + b.w - 1) - b.y;
    const alpha = g.pale ? 0.62 : 1;
    for (let k = kMin; k <= kMax; k++) {
      const x0 = k === kMin ? Math.floor(g.dx) : Math.round(cam.x + (k - 0.5) * colW);
      const x1 = k === kMax ? Math.ceil(g.dx + g.dw) : Math.round(cam.x + (k + 0.5) * colW);
      if (x1 <= x0 || x1 < 0 || x0 > W) continue;
      const sx0 = Math.max(0, (x0 - g.dx) / g.s);
      const sx1 = Math.min(g.iw, (x1 - g.dx) / g.s);
      if (sx1 <= sx0) continue;
      const tx = Math.min(b.x + b.w - 1, k + b.y + b.h - 1);
      const ty = tx - k;
      list.push({
        type: 'w',
        data: { src: g.src, sx: sx0, sw: sx1 - sx0, sh: g.ih, dx: x0, dy: g.dy, dw: x1 - x0, dh: g.dh, alpha, shadow: 0 },
        depth: tx + ty, y: ty,
      });
    }
  }

  for (const pr of T.props) {
    const [name, x, y, opts] = pr;
    const def = T.propTypes[name];
    const meta = def && manifest.props[name];
    if (!meta) continue;
    const s = toScreen(x, y);
    const targetH = def.height * CHARACTER_HEIGHT_PX * z;
    if (s.x < -targetH * 2 || s.x > W + targetH * 2 || s.y < -20 || s.y > H + targetH * 2) continue;
    const smallImg = getImage(assetUrl(meta.imageSmall));
    const fullImg = targetH > meta.solidHeightSmall * 1.1 ? getImage(assetUrl(meta.image)) : null;
    const img = fullImg || smallImg;
    if (!img) continue;
    const small = img === smallImg;
    const [iw, ih] = small ? meta.sizeSmall : meta.size;
    let [ax, ay] = small ? meta.anchorSmall : meta.anchor;
    const flip = !!opts?.flip;
    if (flip) ax = iw - ax;
    const scale = targetH / (small ? meta.solidHeightSmall : meta.solidHeight);
    const gx = s.x, gy = s.y + TILE_H * z * 0.18;
    list.push({
      type: 'w',
      data: {
        src: variant(img, img.src, flip, false), sx: 0, sw: iw, sh: ih,
        dx: gx - ax * scale, dy: gy - ay * scale, dw: iw * scale, dh: ih * scale,
        alpha: 1, shadow: def.shadow ? iw * scale * 0.42 : 0, gx, gy, z,
      },
      depth: x + y, y,
    });
  }
}

export function drawWorldItem(d) {
  const ctx = getCtx();
  if (d.shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(d.gx, d.gy - d.z, d.shadow, 4.5 * d.z, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const prevQ = ctx.imageSmoothingQuality;
  ctx.imageSmoothingQuality = spriteSmoothing();
  if (d.alpha < 1) ctx.globalAlpha = d.alpha;
  ctx.drawImage(d.src, d.sx, 0, d.sw, d.sh, d.dx, d.dy, d.dw, d.dh);
  if (d.alpha < 1) ctx.globalAlpha = 1;
  ctx.imageSmoothingQuality = prevQ;
}

// ─── Badges (drawn above everything) ─────────────────────────

export function drawWorldBadges() {
  if (!isTownshipEnabled()) return;
  const ctx = getCtx();
  const z = getZoom();
  const { W, H } = getSize();
  const showText = z >= 0.55;
  const font = Math.round(Math.max(10, Math.min(13, 11 * z)));
  const icon = Math.round(font * 1.5);
  ctx.save();
  ctx.font = `600 ${font}px system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const ready = upgradeReadyPlots();
  for (const p of T.plots) {
    const st = getPlotStatus(p.id);
    // Middle of the plot's front-left edge, just outside it.
    const s = toScreen(p.x + p.w / 2 - 0.5, p.y + p.h - 0.5);
    const cx = s.x - 4 * z, cy = s.y + 12 * z;
    if (cx < -200 || cx > W + 200 || cy < -40 || cy > H + 40) continue;
    const label = showText ? (T.strings.plotKinds[p.kind]?.title || '') + ' · ' + T.strings.status[st] : '';
    const tw = label ? ctx.measureText(label).width + 8 : 0;
    const pad = 4, h = icon + pad * 2, w = icon + pad * 2 + tw;
    const x = cx - w / 2, y = cy - h / 2;
    ctx.fillStyle = PLOT_STYLE[st].pill;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = PLOT_STYLE[st].stroke;
    ctx.stroke();
    const img = getImage(STATUS_ICON_URL[st]);
    if (img) ctx.drawImage(img, x + pad, y + pad, icon, icon);
    if (label) {
      ctx.fillStyle = '#f4ead8';
      ctx.fillText(label, x + pad + icon + 6, cy + 0.5);
    }
    if (ready.has(p.id)) drawUpgradeBadge(ctx, cx, y - 4 * z, icon, pad, showText);
  }
  ctx.restore();
}

// A green "Upgrade ready" pill above a plot badge (milestones.js).
function drawUpgradeBadge(ctx, cx, bottom, icon, pad, showText) {
  const label = showText ? T.strings.upgradeReady : '';
  const tw = label ? ctx.measureText(label).width + 8 : 0;
  const h = icon + pad * 2, w = icon + pad * 2 + tw;
  const x = cx - w / 2, y = bottom - h;
  ctx.fillStyle = 'rgba(31,122,53,0.94)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(200,255,210,0.9)';
  ctx.stroke();
  const img = getImage(UPGRADE_ICON_URL);
  if (img) ctx.drawImage(img, x + pad, y + pad, icon, icon);
  if (label) {
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, x + pad + icon + 6, y + h / 2 + 0.5);
  }
}

// ─── Hit-testing ─────────────────────────────────────────────

function tileAt(sx, sy) {
  const z = getZoom(), cam = getCam();
  const rx = (sx - cam.x) / (HW * z), ry = (sy - cam.y) / (HH * z);
  return { tx: Math.round((rx + ry) / 2), ty: Math.round((ry - rx) / 2) };
}

// Building art first (front-most wins), then the ground tile under the point.
export function worldHitTest(sx, sy) {
  if (!isTownshipEnabled()) return null;
  let best = null, bestDepth = -Infinity;
  for (const b of T.buildings) {
    const g = lastGeom.get(b.id);
    if (!g || sx < g.lx || sx > g.rx || sy < g.dy) continue;
    // Below the footprint's front edges is ground in front of the building.
    const edgeY = sx <= g.bx
      ? g.ly + (sx - g.lx) * (g.by - g.ly) / Math.max(1, g.bx - g.lx)
      : g.by + (sx - g.bx) * (g.ry - g.by) / Math.max(1, g.rx - g.bx);
    if (sy > edgeY) continue;
    const d = b.x + b.w + b.y + b.h;
    if (d > bestDepth) { bestDepth = d; best = b; }
  }
  if (best) return { kind: 'building', id: best.id };
  const { tx, ty } = tileAt(sx, sy);
  return worldObjectAtTile(tx, ty);
}

export function getWorldSpriteUrl(sprite) {
  const meta = manifestState === 'ready' && manifest.buildings[sprite];
  return meta ? assetUrl(meta.imageSmall) : null;
}

