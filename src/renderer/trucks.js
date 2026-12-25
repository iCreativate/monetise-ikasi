// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Delivery trucks on the map
//  One truck per booked delivery, placed from the order and the clock
//  (truck-rules.js); nothing is stored. The truck art faces +x and is
//  mirrored for +y. Until the image loads (or if it fails) no truck is
//  drawn; deliveries work the same either way. docs/PROCUREMENT.md
// ═══════════════════════════════════════════════════════════════

import { TILE_W } from '../config.js';
import { getCtx, getSize, getZoom, toScreen } from '../engine.js';
import { PROCUREMENT } from '../procurement-config.js';
import { trucksAt } from '../truck-rules.js';
import { truckDeliveries, tradingNow } from '../procurement.js';
import { isTownshipEnabled } from '../world.js';

const CFG = PROCUREMENT.trucks;
let art = null;        // { img, crop, scale } once loaded
let loading = false;

function load() {
  if (loading) return;
  loading = true;
  fetch(CFG.art.base + CFG.art.manifest, { cache: 'no-cache' })
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then(doc => {
      const meta = doc.vehicles?.[CFG.art.id];
      if (!meta) throw new Error('no ' + CFG.art.id);
      const img = new Image();
      img.onload = () => { art = { img, crop: meta.crop, scale: meta.scale }; };
      img.onerror = () => console.warn('[trucks] image failed', meta.image);
      img.src = `${CFG.art.base}${meta.image}?v=${doc.build || ''}`;
    })
    .catch(err => console.warn('[trucks] vehicles.json unavailable; no trucks are drawn', err));
}

// Trucks to draw this frame, as depth-sorted renderables.
export function pushTruckRenderables(renderables) {
  if (!isTownshipEnabled()) return;
  if (!art) { load(); return; }
  const deliveries = truckDeliveries();
  if (!deliveries.length) return;
  for (const t of trucksAt(deliveries, tradingNow(), CFG.stops, CFG)) {
    renderables.push({ type: 't', data: t, depth: t.x + t.y, y: t.y });
  }
}

export function drawTruck(t) {
  if (!art || t.alpha <= 0) return;
  const ctx = getCtx();
  const z = getZoom();
  const s = (CFG.art.lengthTiles * TILE_W / 2) * z / CFG.art.sideSpanPx;
  const [cx, cy, cx2, cy2] = art.crop;
  const w = (cx2 - cx) * s, h = (cy2 - cy) * s;
  const p = toScreen(t.x, t.y);
  const gx = (CFG.art.ground[0] - cx) * s, gy = (CFG.art.ground[1] - cy) * s;
  const { W, H } = getSize();
  if (p.x + w < 0 || p.x - w > W || p.y + h < 0 || p.y - h > H) return;
  ctx.save();
  ctx.globalAlpha = t.alpha;
  ctx.translate(p.x, p.y);
  if (t.facing === '+y') ctx.scale(-1, 1);
  ctx.drawImage(art.img, -gx, -gy, w, h);
  ctx.restore();
}
