// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Character Animation Manager
//
//  Picks and plays the right sprite animation for a character from its
//  state (idle / working / sitting / walking) and heading, and draws it
//  anchored on the ground baseline at a uniform scale (never stretched).
//
//  Does not touch game state or the DOM at import time, so the timing and
//  frame-selection logic can be tested in Node (tools/character-anim-test.mjs).
//  Drawing needs a 2D context and loaded images; if either is missing,
//  draw() returns false and the caller keeps its procedural drawing.
//
//  Directions are the four screen views the artwork has:
//    S = towards the viewer, N = away, E = facing screen-right, W = screen-left.
//  A side view that exists only for one facing is mirrored for the other.
//  Characters whose walk atlas also has SW, NW, NE and SE rows use all eight;
//  the eight tile moves of the pathfinder map one-to-one onto those views.
// ═══════════════════════════════════════════════════════════════

import { CHARACTER_BASE_URL, CHARACTER_HEIGHT_PX, CHARACTER_TIMING } from './character-config.js';
import { spriteSmoothing } from './ui/ui-settings.js';
import { trackLoad, trackImage } from './loading.js';

export const CHARACTER_STATES = ['idle', 'working', 'sitting', 'walking'];

// logical state -> atlas keys to try, best first. Walking has no substitute on purpose:
// a character without a walk cycle must be flagged, not given somebody else's.
const FALLBACK = {
  // A walk-only character standing still uses its own neutral walk frame (feet together), never another person's art.
  idle: ['idle', 'static', 'walk'],
  working: ['work', 'idle', 'static'],
  sitting: ['sit', 'idle', 'static'],
  walking: ['walk'],
};

// ── library: the data file plus lazily loaded atlases ─────────────

export class CharacterLibrary {
  constructor() {
    this.data = null;
    this.baseUrl = CHARACTER_BASE_URL;
    this.images = new Map();     // path -> {img, ok}
    this.warned = new Set();
  }

  setData(json, baseUrl = CHARACTER_BASE_URL) {
    this.data = json;
    this.baseUrl = baseUrl;
  }

  async load(baseUrl = CHARACTER_BASE_URL) {
    try {
      const res = await trackLoad(fetch(baseUrl + 'characters.json', { cache: 'no-cache' }));
      if (!res.ok) throw new Error('HTTP ' + res.status);
      this.setData(await res.json(), baseUrl);
      return true;
    } catch (err) {
      // Optional asset: the game keeps its procedural characters.
      console.warn('[characters] animation data not loaded:', err.message);
      return false;
    }
  }

  get ready() { return !!this.data; }
  has(id) { return !!(this.data && this.data.characters[id]); }
  info(id) { return this.data ? this.data.characters[id] || null : null; }
  ids() { return this.data ? Object.keys(this.data.characters) : []; }
  get figureHeightPx() { return this.data.reference.figureHeightPx; }

  // Which logical states a character can really play (without falling back to something else).
  supports(id) {
    const c = this.info(id);
    const s = c ? c.states : {};
    return { idle: !!s.idle, working: !!s.work, sitting: !!s.sit, walking: !!s.walk, static: !!s.static };
  }

  // Resolve a logical state to the atlas actually used. degraded = a substitute was needed.
  resolve(id, state) {
    const c = this.info(id);
    if (!c) return null;
    const chain = FALLBACK[state] || [];
    for (let i = 0; i < chain.length; i++) {
      if (c.states[chain[i]]) return { key: chain[i], degraded: i > 0 };
    }
    return null;
  }

  // Image for an atlas path, or null while it is loading / if it failed.
  getImage(path) {
    let e = this.images.get(path);
    if (!e) {
      e = { img: null, ok: false };
      this.images.set(path, e);
      if (typeof Image !== 'undefined') {
        const img = new Image();
        img.onload = () => { e.ok = true; };
        img.onerror = () => { e.ok = false; e.failed = true; console.warn('[characters] could not load', path); };
        img.src = this.baseUrl + path + (this.data && this.data.build ? '?v=' + this.data.build : '');   // build hash defeats stale cached atlases
        trackImage(img);
        e.img = img;
      }
    }
    return e.ok ? e.img : null;
  }

  failed(path) {
    const e = this.images.get(path);
    return !!(e && e.failed);
  }

  preload(ids, keys = ['walk', 'idle', 'work', 'sit', 'static'], withHalf = false) {
    for (const id of ids) {
      const c = this.info(id);
      if (!c) continue;
      for (const k of keys) {
        if (!c.states[k]) continue;
        this.getImage(c.states[k].image);
        if (withHalf) this.getImage(c.states[k].imageHalf);
      }
    }
  }

  warnOnce(msg) {
    if (this.warned.has(msg)) return;
    this.warned.add(msg);
    console.warn('[characters] ' + msg);
  }
}

export const characterLibrary = new CharacterLibrary();
export function loadCharacterLibrary(baseUrl = CHARACTER_BASE_URL) { return characterLibrary.load(baseUrl); }

// ── helpers ───────────────────────────────────────────────────────

// Tile-space movement -> one of the four screen views. Axis-aligned tile moves
// are diagonal on screen (side views); the diagonal tile moves are straight
// down/up the screen (front/back views). prev adds hysteresis.
export function dirFromDelta(dx, dy, prev = null, margin = CHARACTER_TIMING.directionMargin) {
  const sx = dx - dy;           // screen x in half-tile units
  const sy = (dx + dy) * 0.5;   // screen y in half-tile units
  if (sx === 0 && sy === 0) return prev || 'S';
  const ax = Math.abs(sx), ay = Math.abs(sy);
  let side = ax >= ay;
  if (prev) {
    // stay in the previous kind of view unless the new one clearly wins
    const prevSide = prev === 'E' || prev === 'W';
    if (prevSide && !side && ay < ax * margin) side = true;
    else if (!prevSide && side && ax < ay * margin) side = false;
  }
  return side ? (sx >= 0 ? 'E' : 'W') : (sy >= 0 ? 'S' : 'N');
}

// Eight views, clockwise from screen-right. In tile space rotated by 45°
// (u = dx - dy across the screen, v = dx + dy down it) each pathfinder move
// lands in the middle of its sector: +x is SE, +y is SW, (+1, +1) is S.
export const DIRS8 = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
const DIRS4 = ['S', 'N', 'E', 'W'];
const SECTOR = Math.PI / 4;

export function dirFromDelta8(dx, dy, prev = null, hysteresisDeg = CHARACTER_TIMING.directionHysteresisDeg) {
  const u = dx - dy, v = dx + dy;
  if (u === 0 && v === 0) return prev || 'S';
  const ang = Math.atan2(v, u);
  const pi = prev ? DIRS8.indexOf(prev) : -1;
  if (pi >= 0) {
    // stay in the previous view until the heading is clearly past its sector edge
    let off = Math.abs(ang - pi * SECTOR) % (2 * Math.PI);
    if (off > Math.PI) off = 2 * Math.PI - off;
    if (off <= SECTOR / 2 + hysteresisDeg * Math.PI / 180) return prev;
  }
  return DIRS8[((Math.round(ang / SECTOR) % 8) + 8) % 8];
}

// A walk atlas with a row for every one of the eight views.
export function hasEightDirs(walk) {
  return !!walk && DIRS8.every(d => walk.dirs[d]);
}

// Frame index for a cycle phase. Snaps a phase that lands a hair off a frame
// boundary (repeated float addition drifts), so a cycle that divides exactly
// into ticks (6 frames over 0.9 s at 60 fps) still times evenly.
function frameOf(phase, frames) {
  const p = phase * frames;
  const r = Math.round(p);
  return (Math.abs(p - r) < 1e-9 ? r : Math.floor(p)) % frames;
}

export function depthOf(tileX, tileY) { return tileX + tileY; }   // same key as src/renderer/index.js

// Stable depth sort used for characters; ties fall back to y like the main renderer.
export function sortByDepth(entries) {
  return entries
    .map((e, i) => ({ e, i, d: depthOf(e.x, e.y) }))
    .sort((a, b) => a.d - b.d || a.e.y - b.e.y || a.i - b.i)
    .map(o => o.e);
}

// ── animator: one per on-screen character ─────────────────────────

export class CharacterAnimator {
  constructor(id, lib = characterLibrary, opts = {}) {
    this.id = id;
    this.lib = lib;
    this.timing = Object.assign({}, CHARACTER_TIMING, opts.timing || {});
    this.heightPx = opts.heightPx || CHARACTER_HEIGHT_PX;
    this.dir = opts.dir || 'S';
    this.state = 'idle';           // requested logical state
    this.key = null;               // atlas key playing now
    this.degraded = false;
    this.hold = false;             // standing on a neutral walk frame (walk-only characters)
    this.phase = opts.phase !== undefined ? opts.phase : 0;   // walking: 0..1 through the cycle
    this.t = 0;                    // seconds inside the current non-walking clip
    this.seat = { mode: 'seated', t: 0, variant: 0 };         // sitting sub-state
    this.speed = 1;                // walk playback multiplier
    this.fade = null;              // {from: layer, t, dur}
    this.pending = null;           // {state, waited, opts} while a walk finishes its step
    this._select('idle');
  }

  // ── control ──
  setSpeed(mult) { this.speed = Math.max(0, mult); }
  setHeightPx(px) { this.heightPx = px; }
  setSeatVariant(i) { this.seat.variant = i; }

  setDirection(dir) {
    if (dir === this.dir) return;
    if (this.key === 'walk') this._startFade(this.timing.directionFadeSeconds);
    this.dir = dir;
  }

  // heading in tile space (dx, dy): sets the direction with hysteresis
  face(dx, dy) {
    const walk = this.lib.ready ? this.lib.info(this.id)?.states.walk : null;
    this.setDirection(hasEightDirs(walk)
      ? dirFromDelta8(dx, dy, this.dir, this.timing.directionHysteresisDeg)
      : dirFromDelta(dx, dy, DIRS4.includes(this.dir) ? this.dir : null, this.timing.directionMargin));
  }

  setState(state, o = {}) {
    if (!CHARACTER_STATES.includes(state)) throw new Error('unknown character state: ' + state);
    // already standing up: just change where we end up
    if (this.seat.mode === 'standing-up') { this.seat.then = { state, opts: o }; return; }
    // asked to keep walking while a stop was pending: cancel the stop
    if (state === 'walking' && this.key === 'walk' && !this.hold) { this.pending = null; this.state = state; return; }
    if (this.pending) {
      // a stop is already waiting for the end of the step: only the destination changes
      this.pending.state = state; this.pending.opts = o; this.state = state;
      return;
    }
    if (state === this.state) return;
    // leaving a walk: finish the step first so the feet land together, then cross-fade
    if (this.key === 'walk' && !this.hold && !o.immediate) {
      this.pending = { state, waited: 0, opts: o };
      this.state = state;
      return;
    }
    // leaving a sit that has a stand-up sequence: play it backwards first
    if (this.key === 'sit' && !o.immediate) {
      const sit = this.lib.info(this.id).states.sit;
      if (sit.transition && this.seat.mode === 'seated') {
        this.seat = { mode: 'standing-up', t: 0, variant: this.seat.variant, then: { state, opts: o } };
        return;   // the state flips when the stand-up finishes
      }
    }
    this._switch(state);
  }

  _switch(state) {
    this._startFade(this.timing.fadeSeconds);
    this.state = state;
    this._select(state);
  }

  _select(state) {
    const r = this.lib.ready ? this.lib.resolve(this.id, state) : null;
    this.key = r ? r.key : null;
    this.degraded = r ? r.degraded : false;
    // idle -> static or a neutral walk frame is the normal case for characters without an idle clip; other gaps are worth reporting
    if (r && r.degraded && state !== 'idle') this.lib.warnOnce(this.id + ': no ' + state + ' animation, showing ' + r.key + ' instead');
    if (!r && this.lib.ready) this.lib.warnOnce(this.id + ': no ' + state + ' animation available');
    this.t = 0;
    const wasHold = this.hold;
    this.hold = !!r && r.key === 'walk' && state !== 'walking';
    if (r && r.key === 'walk' && state === 'walking' && wasHold) {
      // start walking from the pose the character was standing in
      const w = this.lib.info(this.id).states.walk, d = w.dirs[this.dir] || w.dirs.S;
      this.phase = d.neutral[0] / d.frames;
    }
    if (state === 'sitting') {
      const sit = this.key === 'sit' ? this.lib.info(this.id).states.sit : null;
      this.seat = { mode: sit && sit.transition ? 'sitting-down' : 'seated', t: 0, variant: this.seat.variant };
    }
  }

  _startFade(dur) {
    const from = this.currentFrame();   // the frame being left; rescaled at draw time so zoom changes do not matter
    this.fade = from ? { from, t: 0, dur } : null;
  }

  // ── time ──
  update(dt) {
    if (!this.lib.ready || this.key === null) return;
    if (this.fade) {
      this.fade.t += dt;
      if (this.fade.t >= this.fade.dur) this.fade = null;
    }
    const c = this.lib.info(this.id);
    if (this.key === 'walk' && this.hold) return;
    if (this.key === 'walk') {
      const w = c.states.walk;
      const cyc = w.cycleSeconds || this.timing.walkCycleSeconds;
      const adv = (dt * this.speed) / cyc;
      if (this.pending) {
        // advance, and switch once the frame is a neutral (feet together) frame or we waited long enough
        const d = w.dirs[this.dir];
        const before = this.phase;
        this.phase = (this.phase + adv) % 1;
        this.pending.waited += adv;
        const fr = frameOf(this.phase, d.frames);
        const crossed = frameOf(before, d.frames) !== fr;
        if ((crossed && d.neutral.includes(fr)) || this.pending.waited >= this.timing.maxStopWaitCycles) {
          const next = this.pending.state;
          this.pending = null;
          this._switch(next);
        }
      } else {
        this.phase = (this.phase + adv) % 1;
      }
      return;
    }
    this.t += dt;
    if (this.key === 'sit') {
      const s = c.states.sit, fps = s.transitionFps || this.timing.sitTransitionFps;
      if (this.seat.mode === 'sitting-down') {
        this.seat.t += dt;
        if (this.seat.t * fps >= s.transition.length) this.seat = { mode: 'seated', t: 0, variant: this.seat.variant };
      } else if (this.seat.mode === 'standing-up') {
        this.seat.t += dt;
        if (this.seat.t * fps >= s.transition.length) {
          const th = this.seat.then;
          this.seat = { mode: 'seated', t: 0, variant: this.seat.variant };
          this._switch(th.state);
        }
      }
    }
  }

  // ── frame selection (pure; no DOM) ──
  // Returns the atlas, source rectangle and anchor for the current moment, or null.
  currentFrame() {
    if (!this.lib.ready || this.key === null) return null;
    const c = this.lib.info(this.id);
    const s = c.states[this.key];
    let row = 0, col = 0, mirror = false, label = this.key;
    if (this.key === 'walk') {
      const d = s.dirs[this.dir] || s.dirs.S;
      row = d.row; mirror = d.mirror;
      col = this.hold ? d.neutral[0] : frameOf(this.phase, d.frames);
      label = (this.hold ? 'stand/' : 'walk/') + this.dir;
    } else if (this.key === 'idle') {
      col = s.loop === 'loop' ? Math.floor(this.t * s.fps) % s.frames : 0;
      mirror = false;
    } else if (this.key === 'work') {
      col = Math.floor(this.t * (s.fps || this.timing.workFps)) % s.frames;
    } else if (this.key === 'sit') {
      const fps = s.transitionFps || this.timing.sitTransitionFps;
      if (this.seat.mode === 'sitting-down') {
        col = s.transition[Math.min(s.transition.length - 1, Math.floor(this.seat.t * fps))];
      } else if (this.seat.mode === 'standing-up') {
        const n = s.transition.length;
        col = s.transition[Math.max(0, n - 1 - Math.floor(this.seat.t * fps))];
      } else {
        col = s.seated[this.seat.variant % s.seated.length];
      }
    }
    return { key: this.key, atlas: s, row, col, mirror, label, bakedShadow: !!s.bakedShadow, group: !!c.group };
  }

  // The character's own still pose, for when the atlas being played could not be loaded.
  _standInFrame(exceptKey) {
    const c = this.lib.info(this.id);
    for (const k of ['idle', 'static']) {
      const s = c.states[k];
      if (s && k !== exceptKey && !this.lib.failed(s.image)) {
        return { key: k, atlas: s, row: 0, col: 0, mirror: false, label: k, bakedShadow: !!s.bakedShadow, group: !!c.group };
      }
    }
    return null;
  }

  // Draw description for a frame at a draw size: image path, source rect, anchor and scale.
  // scale = screen px per atlas px. The half-size atlas is used when the figure is drawn at half scale or less.
  _layerOf(f, alpha, heightPx, zoom, forceFull = false) {
    const a = f.atlas;
    let scale = (heightPx * zoom) / this.lib.figureHeightPx;
    let path = a.image, k = 1, half = false;
    if (!forceFull && scale <= 0.5 && a.imageHalf) { path = a.imageHalf; k = 0.5; scale *= 2; half = true; }
    const cw = a.cell[0] * k, ch = a.cell[1] * k;
    return {
      path, alpha,
      sx: f.col * cw, sy: f.row * ch, sw: cw, sh: ch,
      ax: a.anchor[0] * k, ay: a.anchor[1] * k,
      scale, mirror: f.mirror, label: f.label, bakedShadow: f.bakedShadow, key: f.key,
      half, frame: f, heightPx, zoom,
    };
  }

  // Layers to paint, bottom first: the previous frame while a cross-fade runs, then the current one fading in.
  layers(zoom = 1, heightPx = this.heightPx) {
    const f = this.currentFrame();
    if (!f) return [];
    const cur = this._layerOf(f, 1, heightPx, zoom);
    if (this.fade) {
      cur.alpha = Math.min(1, this.fade.t / this.fade.dur);
      return [this._layerOf(this.fade.from, 1, heightPx, zoom), cur];
    }
    return [cur];
  }

  // ── drawing ──
  // (sx, sy) is the point on the ground the character stands on, in screen px.
  // Returns true if something was drawn; false means "use the procedural character".
  draw(ctx, sx, sy, zoom = 1, o = {}) {
    const heightPx = o.heightPx || this.heightPx;
    let layers = this.layers(zoom, heightPx);
    if (!layers.length) return false;
    const top = layers[layers.length - 1];
    if (this.lib.failed(top.frame.atlas.image)) {
      const f = this._standInFrame(top.key);
      this.lib.warnOnce(this.id + ': ' + top.key + ' atlas failed to load (' + top.frame.atlas.image + '), showing '
        + (f ? 'its own ' + f.key + ' pose' : 'the procedural figure'));
      if (!f) return false;
      layers = [this._layerOf(f, 1, heightPx, zoom)];
    }
    let drawn = false;
    if (o.shadow !== false && !layers[layers.length - 1].bakedShadow) {
      const H = heightPx * zoom;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, H * 0.16, H * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const prevSmooth = ctx.imageSmoothingEnabled, prevQ = ctx.imageSmoothingQuality;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = spriteSmoothing();
    for (let L of layers) {
      let img = this.lib.getImage(L.path);
      if (!img && L.half) {
        // the half-size atlas is still loading: draw from the full-size one meanwhile
        L = this._layerOf(L.frame, L.alpha, L.heightPx, L.zoom, true);
        img = this.lib.getImage(L.path);
      }
      if (!img) continue;
      const w = L.sw * L.scale, h = L.sh * L.scale;
      const dx = -L.ax * L.scale, dy = sy - L.ay * L.scale;
      const prevA = ctx.globalAlpha;
      ctx.globalAlpha = prevA * L.alpha;
      if (L.mirror) {
        ctx.save();
        ctx.translate(sx, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, L.sx, L.sy, L.sw, L.sh, dx, dy, w, h);
        ctx.restore();
      } else {
        ctx.drawImage(img, L.sx, L.sy, L.sw, L.sh, sx + dx, dy, w, h);
      }
      ctx.globalAlpha = prevA;
      drawn = true;
    }
    ctx.imageSmoothingEnabled = prevSmooth;
    ctx.imageSmoothingQuality = prevQ;
    return drawn;
  }

  status() {
    return { id: this.id, state: this.state, key: this.key, dir: this.dir, degraded: this.degraded,
             phase: this.phase, seat: this.seat.mode, pending: !!this.pending, hold: this.hold };
  }
}

// Draw several characters back to front. entries: {animator, x, y} with tile coordinates;
// project(x, y) -> {x, y} screen position of the tile point the character stands on.
export function drawCharactersSorted(ctx, entries, project, zoom = 1) {
  const out = [];
  for (const e of sortByDepth(entries)) {
    const p = project(e.x, e.y);
    const ok = e.animator.draw(ctx, p.x, p.y, zoom, e.opts || {});
    out.push({ entry: e, drawn: ok });
  }
  return out;
}
