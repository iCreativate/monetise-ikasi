// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Township world (layout, plots, selection)
//  Builds the township from TOWNSHIP_WORLD: roads and yard paths
//  become corridor tiles, the spaza is placed on the player's lot,
//  and plots track owned / available / locked. Drawing lives in
//  renderer/world.js. All state kept in G.world is plain data.
// ═══════════════════════════════════════════════════════════════

import { MAP_W, MAP_H, OFFICE_TYPES, COMMON_ROOMS } from './config.js';
import { TOWNSHIP_WORLD as T } from './world-config.js';
import { G } from './game.js';
import { addCorridor, addCorridorLine, placeRoom } from './map.js';
import { showToast } from './ui/toast.js';
import { formatMoney } from './format.js';

let roadMask = null; // Uint8Array [y * MAP_W + x] = 1 on road lanes

export function isTownshipEnabled() {
  return !!T.enabled;
}

function roadRect(r) {
  return r.axis === 'x'
    ? { x: 0, y: r.at, w: MAP_W, h: T.blockSize }
    : { x: r.at, y: 0, w: T.blockSize, h: MAP_H };
}

// Floor plan for initFloorPlan: the lot plus every road is floor (roads are
// corridors); the back yard is the existing land-purchase expansion.
export function getTownshipPlan() {
  const p = T.plan;
  return {
    name: p.name,
    startRegions: [p.lot, ...T.roads.map(roadRect)],
    expansions: p.expansions,
    lobbyPos: p.lobbyPos,
    // Read by the AI CEO's room-placement scoring.
    corridorY: p.lot.y + Math.floor(p.lot.h / 2),
    corridorX: [p.lot.x, p.lot.x + p.lot.w],
  };
}

// Lay roads, yard paths and the prebuilt spaza. Call after initFloorPlan
// and after the lobby is placed.
export function buildTownshipMap() {
  roadMask = new Uint8Array(MAP_W * MAP_H);
  for (const r of T.roads) {
    const rr = roadRect(r);
    for (let y = rr.y; y < rr.y + rr.h; y++) {
      for (let x = rr.x; x < rr.x + rr.w; x++) {
        if (x < 0 || x >= MAP_W || y < 0 || y >= MAP_H) continue;
        roadMask[y * MAP_W + x] = 1;
        addCorridor(x, y);
      }
    }
  }
  for (const c of T.plan.corridors) addCorridorLine(...c);

  for (const pr of T.plan.prebuiltRooms) {
    const room = placeRoom(pr.type, pr.x, pr.y, pr.w, pr.h, pr.rot || 0);
    if (room) {
      room.constructionProgress = 1;
      room.constructionTick = room.constructionTime;
    } else {
      console.warn('[world] prebuilt room could not be placed', pr);
    }
  }

  G.world.plots = {};
  for (const p of T.plots) G.world.plots[p.id] = p.status;
  G.world.selected = null;
}

// Called once the player starts: the prebuilt shop is paid for at its
// normal build cost, exactly as if the player had built it first.
// A business that owns its premises (the spaza) skips the build charge.
export function startTownship({ chargePrebuilt = true } = {}) {
  const all = { ...OFFICE_TYPES, ...COMMON_ROOMS };
  let total = 0;
  for (const pr of T.plan.prebuiltRooms) total += all[pr.type]?.cost || 0;
  if (chargePrebuilt && total > 0) {
    G.money -= total;
    G.uiDirty = true;
  }
  G.completedTriggers.add('first_room');
}

export function isRoadTile(x, y) {
  return !!roadMask && x >= 0 && x < MAP_W && y >= 0 && y < MAP_H && roadMask[y * MAP_W + x] === 1;
}

export function getPlotStatus(plotId) {
  return G.world.plots[plotId] || T.plots.find(p => p.id === plotId)?.status || 'locked';
}

export function getPlotDef(plotId) {
  return T.plots.find(p => p.id === plotId) || null;
}

export function describeUnlock(plot) {
  const need = plot?.unlock?.totalRevenue;
  if (!need) return '';
  return `${formatMoney(need)} (${formatMoney(Math.min(G.totalRevenue, need))} so far)`;
}

// Throttled from the UI loop: open locked plots whose condition is met.
export function updateWorld() {
  for (const p of T.plots) {
    if (getPlotStatus(p.id) !== 'locked' || !p.unlock) continue;
    if (p.unlock.totalRevenue && G.totalRevenue >= p.unlock.totalRevenue) {
      G.world.plots[p.id] = 'available';
      const name = T.strings.plotKinds[p.kind]?.title || p.id;
      showToast(T.strings.plotUnlocked.replace('{name}', name));
    }
  }
}

function inRect(r, tx, ty) {
  return tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h;
}

// Tile lookup used by selection: building footprint first, then plot, then landmark.
export function worldObjectAtTile(tx, ty) {
  for (const b of T.buildings) {
    if (inRect(b, tx, ty)) return { kind: 'building', id: b.id };
  }
  for (const p of T.plots) {
    if (inRect(p, tx, ty)) return { kind: 'plot', id: p.id };
  }
  for (const l of T.landmarks) {
    if (inRect(l, tx, ty)) return { kind: 'landmark', id: l.id };
  }
  return null;
}

export function selectWorld(sel) {
  G.world.selected = sel ? { kind: sel.kind, id: sel.id } : null;
}

export function isWorldSelected(kind, id) {
  const s = G.world.selected;
  return !!s && s.kind === kind && s.id === id;
}

// Footprint / area of a selection target, in tiles.
export function getWorldRect(sel) {
  if (!sel) return null;
  if (sel.kind === 'building') return T.buildings.find(b => b.id === sel.id) || null;
  if (sel.kind === 'plot') return getPlotDef(sel.id);
  if (sel.kind === 'landmark') return T.landmarks.find(l => l.id === sel.id) || null;
  return null;
}

// Copy for the info panel. A building on a plot is described by its plot.
export function getWorldInfo(sel) {
  const S = T.strings;
  if (!sel) return null;
  if (sel.kind === 'building') {
    const b = T.buildings.find(x => x.id === sel.id);
    if (!b) return null;
    if (b.plot) return { ...getWorldInfo({ kind: 'plot', id: b.plot }), sprite: b.sprite };
    const s = S.buildings[b.sprite] || { title: b.sprite, text: '' };
    return { title: s.title, text: s.text, status: null, sprite: b.sprite };
  }
  if (sel.kind === 'plot') {
    const p = getPlotDef(sel.id);
    if (!p) return null;
    const status = getPlotStatus(p.id);
    const k = S.plotKinds[p.kind] || { title: p.id, text: '' };
    const onPlot = T.buildings.find(b => b.plot === p.id);
    return {
      title: k.title,
      text: k.text.replace('{req}', describeUnlock(p)),
      status,
      statusLabel: S.status[status],
      sprite: p.kind === 'spaza' ? 'spaza_l1' : onPlot?.sprite || null,
      size: `${p.w} × ${p.h} tiles`,
    };
  }
  if (sel.kind === 'landmark') {
    const l = T.landmarks.find(x => x.id === sel.id);
    const s = l && S.landmarks[l.kind];
    return s ? { title: s.title, text: s.text, status: null, sprite: null } : null;
  }
  return null;
}

// Initial camera: over the spaza, a little wider on small (phone) screens.
export function getStartCamera() {
  const c = T.plan.startCamera;
  const small = Math.min(window.innerWidth, window.innerHeight) < 500;
  return { x: c.x, y: c.y, zoom: small ? c.mobileZoom : c.zoom };
}
