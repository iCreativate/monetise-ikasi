// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Scene renderer (cut-away business buildings)
//  Draws a scene room as one picture: the building, then the people
//  inside it, then the walls in front of them. Which picture depends on
//  the business: closed exterior, empty, or stocked. Until the images
//  load (or if they fail) the room is drawn procedurally as before.
// ═══════════════════════════════════════════════════════════════

import { TILE_W } from '../config.js';
import { BUSINESSES } from '../business-config.js';
import { getCtx, getSize, getZoom, toScreen } from '../engine.js';
import { getRoomInstances } from '../map.js';
import { G } from '../game.js';
import { SCENES, SCENE_BASE_URL, sceneScale } from '../scene-config.js';
import { getBusinessRecord, getBusinessStatus, premisesLevelOf } from '../empire.js';
import { getCatalogEntry, isOrderModel } from '../business-registry.js';
import { getBusinessDef } from '../business.js';

let manifest = null;           // scenes.json "scenes", once loaded
const images = new Map();      // "scene:state" -> HTMLImageElement (loaded)
let loading = false;

function load() {
  if (loading) return;
  loading = true;
  fetch(SCENE_BASE_URL + 'scenes.json', { cache: 'no-cache' })
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then(doc => {
      manifest = doc.scenes || {};
      for (const [id, meta] of Object.entries(manifest)) {
        for (const [state, file] of Object.entries(meta.images || {})) {
          const img = new Image();
          img.onload = () => images.set(`${id}:${state}`, img);
          img.onerror = () => console.warn('[scene] image failed', file);
          img.src = `${SCENE_BASE_URL}${file}?v=${doc.build || ''}`;
        }
      }
    })
    .catch(err => console.warn('[scene] scenes.json unavailable; procedural rooms are drawn instead', err));
}

// True once every picture of the room's scene has loaded, so the scene
// never swaps between art and procedural drawing mid-game.
export function isSceneRoom(room) {
  const id = room?.type?.scene;
  if (!id || !SCENES[id]) return false;
  if (!manifest) { load(); return false; }
  return sceneLoaded(id);
}

function sceneLoaded(id) {
  const meta = manifest?.[id];
  return !!meta && Object.keys(meta.images || {}).every(state => images.has(`${id}:${state}`));
}

// The scene drawn for the room now: its premises level's own art when that
// has loaded, otherwise the room's scene.
function sceneIdFor(room) {
  const base = room.type.scene;
  const alt = room.premisesOf && SCENES[base].byLevel?.[premisesLevelOf(room.premisesOf)];
  return alt && SCENES[alt] && sceneLoaded(alt) ? alt : base;
}

// From the business that owns the premises: exterior | empty | stocked for
// a shop, exterior | open for a food business.
export function sceneState(room) {
  const id = room.premisesOf;
  const rec = id ? getBusinessRecord(id) : null;
  if (!rec || getBusinessStatus(id) === 'closed') return 'exterior';
  const entry = getCatalogEntry(id);
  if (isOrderModel(BUSINESSES[entry?.playableDef]?.model)) return 'open';
  const equipped = (entry?.equipment || []).every(e => rec.equipment.includes(e.id));
  const def = getBusinessDef();
  const ledger = G.business;
  if (!equipped || !def || !ledger || ledger.businessId !== id) return 'empty';
  let shelf = 0, cap = 0;
  for (const p of def.products) {
    shelf += ledger.products[p.id]?.shelf || 0;
    cap += p.shelfCap;
  }
  return cap > 0 && shelf >= cap * SCENES[room.type.scene].stockedShelfShare ? 'stocked' : 'empty';
}

// Scene rooms ready to draw this frame, each collecting the people inside it.
export function collectScenes() {
  const out = [];
  for (const room of getRoomInstances()) {
    if (!isSceneRoom(room)) continue;
    const id = sceneIdFor(room);
    out.push({
      room,
      id,
      scene: SCENES[id],
      meta: manifest[id],
      state: sceneState(room),
      people: [],
      // Between the tiles behind the building and the street in front of it.
      depth: room.x + room.y + Math.min(room.w, room.h) - 0.5,
    });
  }
  return out;
}

// Claims a person standing inside a scene room; returns true when claimed.
export function claimPerson(scenes, type, p) {
  const tx = Math.round(p.x), ty = Math.round(p.y);
  for (const s of scenes) {
    const r = s.room;
    if (tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h) {
      s.people.push({ type, data: p, depth: p.x + p.y, y: p.y });
      return true;
    }
  }
  return false;
}

// Screen placement: scale (screen px per source px) and the crop's top left.
function placement(room, scene, meta) {
  const [cx, cy] = meta.crop;
  if (scene.fit === 'slab' && meta.slab) {
    // As renderer/world.js buildingGeom: the silhouette spans the footprint.
    const b = scene.slabTiles || { x: 0, y: 0, w: room.w, h: room.h };
    const F = toScreen(room.x + b.x + b.w - 0.5, room.y + b.y + b.h - 0.5);
    const z = getZoom();
    const s = (b.w + b.h) * (TILE_W / 2) * z / (meta.slab.right - meta.slab.left);
    const lx = F.x - b.w * (TILE_W / 2) * z;
    return { s, dx: lx + (cx - meta.slab.left) * s, dy: F.y - (meta.slab.base[1] - cy) * s };
  }
  const F = toScreen(room.x + room.w - 0.5, room.y + room.h - 0.5);
  const s = sceneScale(scene, TILE_W) * getZoom();
  return { s, dx: F.x - (scene.floor.front[0] - cx) * s, dy: F.y - (scene.floor.front[1] - cy) * s };
}

// drawPerson(entry) draws an agent ('a') or visitor ('v'); drawSpeech(entry)
// repeats their speech bubble over the front walls.
export function drawScene(item, drawPerson, drawSpeech) {
  const { room, id, scene, meta, state, people } = item;
  const img = images.get(`${id}:${scene.stateImages?.[state] || state}`);
  if (!img) return;
  const ctx = getCtx();
  const [cx, cy, cx2, cy2] = meta.crop;
  const { s, dx, dy } = placement(room, scene, meta);
  const dw = (cx2 - cx) * s, dh = (cy2 - cy) * s;
  const { W, H } = getSize();
  if (dx > W || dy > H || dx + dw < 0 || dy + dh < 0) return;

  ctx.drawImage(img, dx, dy, dw, dh);
  // A closed building hides whoever is inside.
  if (state === 'exterior' || people.length === 0) return;

  people.sort((a, b) => a.depth - b.depth || a.y - b.y);
  const pt = ([x, y]) => [dx + (x - cx) * s, dy + (y - cy) * s];
  const trace = (poly) => {
    poly.forEach((v, i) => {
      const [x, y] = pt(v);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
  };
  // Pieces with a depth are painted between the people behind and in
  // front of them; the rest go over everyone, in one clip.
  const base = room.x + room.y;
  const staged = scene.foreground.filter(f => f.depth != null).sort((a, b) => a.depth - b.depth);
  const last = scene.foreground.filter(f => f.depth == null);
  const paint = (pieces) => {
    if (!pieces.length) return;
    ctx.save();
    ctx.beginPath();
    for (const f of pieces) {
      trace(f.outer);
      for (const hole of f.holes || []) trace(hole);
    }
    ctx.clip('evenodd');
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  };
  let i = 0;
  for (const f of staged) {
    while (i < people.length && people[i].depth < base + f.depth) drawPerson(people[i++]);
    paint([f]);
  }
  while (i < people.length) drawPerson(people[i++]);
  paint(last);
  if (drawSpeech) for (const p of people) drawSpeech(p);
}
