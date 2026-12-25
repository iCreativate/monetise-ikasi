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
import { addCorridor, addCorridorLine, placeRoom, rebuildRoom, getRoomInstances, getWalkable } from './map.js';
import { getPremises, ownedBusinessIds } from './empire.js';
import { showToast } from './ui/toast.js';
import { formatMoney } from './format.js';

let roadMask = null; // Uint8Array [y * MAP_W + x] = 1 on road lanes

export function isTownshipEnabled() {
  return !!T.enabled;
}

// A room the township keeps on the map but does not draw (plan.hiddenRooms).
export function isHiddenRoom(room) {
  return !!room && isTownshipEnabled() && (T.plan.hiddenRooms || []).includes(room.typeKey);
}

// The office game's founder (G.ceo) stays in G.agents for the systems that
// refer to it, but in the township it has no job: it is not drawn, listed,
// tapped or moved unless TOWNSHIP_WORLD.ownerOnMap is set.
export function isHiddenAgent(agent) {
  return !!agent && agent.roleKey === 'ceo' && isTownshipEnabled() && !T.ownerOnMap;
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
    const layoutKey = pr.premisesOf ? getPremises(pr.premisesOf)?.layout : null;
    const L = layoutKey ? T.plan.premisesLayouts[layoutKey] : pr;
    const room = placeRoom(pr.type, L.x, L.y, L.w, L.h, L.rot || 0, { theme: L.theme });
    if (room) {
      room.constructionProgress = 1;
      room.constructionTick = room.constructionTime;
      if (pr.premisesOf) {
        room.premisesOf = pr.premisesOf;
        room.layoutKey = layoutKey;
      }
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

// The room that is a business's premises, if it has one.
export function getPremisesRoom(businessId) {
  return getRoomInstances().find(r => r.premisesOf === businessId) || null;
}

// Where a member of a business's staff appears before walking in: a walkable
// tile outside the premises, up to `steps` grid steps from its door (the
// door itself when nothing outside is reachable).
export function staffArrivalPoint(businessId, steps) {
  const room = getPremisesRoom(businessId);
  const door = room?.doors?.[0];
  if (!door) return null;
  const walk = getWalkable();
  const inside = (x, y) => x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;
  const seen = new Set([door.y * MAP_W + door.x]);
  let ring = [{ x: door.x, y: door.y }], best = null;
  for (let d = 0; d < steps && ring.length; d++) {
    const next = [];
    for (const p of ring) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = p.x + dx, y = p.y + dy;
        if (x < 0 || x >= MAP_W || y < 0 || y >= MAP_H || !walk[y]?.[x] || seen.has(y * MAP_W + x)) continue;
        seen.add(y * MAP_W + x);
        next.push({ x, y });
      }
    }
    ring = next;
    best = ring.find(p => !inside(p.x, p.y)) || best;
  }
  return best || { x: door.x, y: door.y };
}

// Moves a business's premises to the footprint of its current level
// (after an upgrade or when a save is loaded). renovate: the shop is closed
// to customers while it is rebuilt. Returns true when the room changed.
export function syncPremisesLayout(businessId, { renovate = false } = {}) {
  const room = getPremisesRoom(businessId);
  const key = getPremises(businessId)?.layout;
  const L = key && T.plan.premisesLayouts[key];
  if (!room || !L || room.layoutKey === key) return false;
  rebuildRoom(room, { x: L.x, y: L.y, w: L.w, h: L.h, rot: L.rot || 0, theme: L.theme, renovate });
  room.layoutKey = key;
  rehomePeople(room);
  return true;
}

// Places the premises room of an owned business that has none on the map
// yet (one without a prebuilt room, e.g. the kota shop when it is bought or
// a save is loaded); otherwise moves it to its level's footprint.
export function ensurePremises(businessId) {
  if (getPremisesRoom(businessId)) return syncPremisesLayout(businessId);
  const key = getPremises(businessId)?.layout;
  const L = key && T.plan.premisesLayouts[key];
  if (!L?.type) return false;
  const room = placeRoom(L.type, L.x, L.y, L.w, L.h, L.rot || 0, { theme: L.theme });
  if (!room) {
    console.warn('[world] premises could not be placed', businessId, key);
    return false;
  }
  room.constructionProgress = 1;
  room.constructionTick = room.constructionTime;
  room.premisesOf = businessId;
  room.layoutKey = key;
  return true;
}

// Every premises room on the map, e.g. after a save is loaded.
export function syncAllPremisesLayouts() {
  for (const room of getRoomInstances()) {
    if (room.premisesOf) syncPremisesLayout(room.premisesOf);
  }
  for (const id of ownedBusinessIds()) ensurePremises(id);
}

// Build time left on each premises the builders are still working on
// (businessId -> ticks), for the save.
export function premisesBuildsLeft() {
  const out = {};
  for (const room of getRoomInstances()) {
    if (!room.premisesOf || !(room.constructionProgress < 1)) continue;
    out[room.premisesOf] = Math.max(1, Math.ceil(room.constructionTime - room.constructionTick));
  }
  return out;
}

// After a save is loaded and the premises are placed: builders who were
// still working carry on for the time they had left. The saved figure is
// used once.
export function restorePremisesBuilds() {
  for (const id of ownedBusinessIds()) {
    const rec = G.empire.businesses[id];
    const left = rec?.buildTicksLeft;
    delete rec.buildTicksLeft;
    const room = getPremisesRoom(id);
    if (!room || !(left > 0)) continue;
    room.constructionTick = Math.max(0, room.constructionTime - Math.min(left, room.constructionTime));
    room.constructionProgress = room.constructionTick / room.constructionTime;
  }
}

// After a rebuild: customers of the shop go home, and anyone now standing
// on a wall or shelf steps to the nearest floor; staff walk back to their post.
function rehomePeople(room) {
  for (const v of G.visitors) {
    if (v.state === 'gone') continue;
    if (v.targetRoom === room && v.state !== 'leaving') v.leave(false);
    stepOntoFloor(v);
  }
  for (const a of G.agents) {
    stepOntoFloor(a);
    a.path = [];
    a.pathIdx = 0;
    if (a.stationRoom) a.returnToStation();
  }
}

function stepOntoFloor(p) {
  const walk = getWalkable();
  const x0 = Math.round(p.x), y0 = Math.round(p.y);
  if (walk[y0]?.[x0]) return;
  for (let r = 1; r < 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (walk[y0 + dy]?.[x0 + dx]) {
          p.x = x0 + dx;
          p.y = y0 + dy;
          p.path = [];
          p.pathIdx = 0;
          return;
        }
      }
    }
  }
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
