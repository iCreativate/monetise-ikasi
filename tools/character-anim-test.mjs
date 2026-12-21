// ═══════════════════════════════════════════════════════════════
//  Character animation manager — logic tests (Node, no browser, no deps)
//  Usage: node tools/character-anim-test.mjs
//  Exercises src/character-anim.js against assets/characters/characters.json:
//  state resolution, frame rectangles inside the atlases, cycle timing,
//  direction mapping, transitions and depth sorting. Pixel-level checks
//  (baseline, clipping) live in tools/asset-audit/p3-validate.py.
// ═══════════════════════════════════════════════════════════════
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CharacterLibrary, CharacterAnimator, dirFromDelta, dirFromDelta8, hasEightDirs, DIRS8, sortByDepth, depthOf, CHARACTER_STATES } from '../src/character-anim.js';
import { BUSINESS_CAST } from '../src/character-config.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = path.join(ROOT, 'assets/characters/');
const data = JSON.parse(fs.readFileSync(BASE + 'characters.json', 'utf8'));
const lib = new CharacterLibrary();
lib.setData(data);
lib.warnOnce = () => {};   // the tests assert on missing states themselves

let pass = 0, fail = 0;
const failures = [];
function check(name, ok, detail = '') {
  if (ok) pass++; else { fail++; failures.push(name + (detail ? ' :: ' + detail : '')); }
}

function pngSize(file) {
  const b = fs.readFileSync(file);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

// ── 1. direction mapping ──
const D = (dx, dy, prev) => dirFromDelta(dx, dy, prev);
check('dir +x is E', D(1, 0) === 'E');
check('dir -x is W', D(-1, 0) === 'W');
check('dir +y is W (screen down-left)', D(0, 1) === 'W');
check('dir -y is E (screen up-right)', D(0, -1) === 'E');
check('dir +x+y is S (down screen)', D(1, 1) === 'S');
check('dir -x-y is N (up screen)', D(-1, -1) === 'N');
check('dir +x-y is E', D(1, -1) === 'E');
check('dir -x+y is W', D(-1, 1) === 'W');
check('zero delta keeps previous', D(0, 0, 'N') === 'N');
check('hysteresis keeps side view on a near-boundary heading', D(3, 1.1, 'E') === 'E' && D(3, 1.1, null) === 'S');
check('hysteresis releases on a clear heading', D(1, 1, 'E') === 'S');

// ── 2. depth sorting ──
{
  const list = [{ n: 'c', x: 5, y: 5 }, { n: 'a', x: 1, y: 2 }, { n: 'b', x: 4, y: 1 }, { n: 'd', x: 2, y: 8 }, { n: 'e', x: 8, y: 2 }];
  const order = sortByDepth(list).map(e => e.n).join('');
  // depths: a3 b5 c10 d10 e10 -> a, b, then ties by y: e(2) d(8) c(5)? y order: e2 < c5 < d8
  check('depth order', order === 'abecd', order);
  check('depthOf is x+y like the renderer', depthOf(3, 4) === 7);
  const t1 = [{ n: 'p', x: 2, y: 2 }, { n: 'q', x: 2, y: 2 }];
  check('stable for identical depth and y', sortByDepth(t1).map(e => e.n).join('') === 'pq');
}

// ── 3. per character: resolution, frame rectangles, cycle timing ──
const matrix = [];
for (const id of lib.ids()) {
  const info = lib.info(id);
  const sup = lib.supports(id);
  const row = { id, role: info.role };
  for (const st of CHARACTER_STATES) {
    const r = lib.resolve(id, st);
    row[st] = r ? (r.degraded ? r.key + '*' : r.key) : '-';
  }
  matrix.push(row);

  // atlases referenced exist, half atlas is exactly half
  for (const [key, s] of Object.entries(info.states)) {
    const f = BASE + s.image, h = BASE + s.imageHalf;
    check(id + ' ' + key + ' atlas exists', fs.existsSync(f));
    check(id + ' ' + key + ' half atlas exists', fs.existsSync(h));
    if (fs.existsSync(f) && fs.existsSync(h)) {
      const [w, hh] = pngSize(f), [w2, h2] = pngSize(h);
      check(id + ' ' + key + ' half = full/2', w2 * 2 === w && h2 * 2 === hh, `${w}x${hh} vs ${w2}x${h2}`);
      s._size = [w, hh];
    }
  }

  // every frame the animator can ask for lies inside its atlas
  const a = new CharacterAnimator(id, lib);
  const rectOk = (frame, tag) => {
    if (!frame) return;
    const [cw, ch] = frame.atlas.cell;
    const [aw, ah] = frame.atlas._size || [0, 0];
    const ok = (frame.col + 1) * cw <= aw && (frame.row + 1) * ch <= ah && frame.col >= 0 && frame.row >= 0;
    check(`${id} ${tag} source rect inside atlas`, ok, `col ${frame.col} row ${frame.row} cell ${cw}x${ch} atlas ${aw}x${ah}`);
  };

  if (sup.walking) {
    a.setState('walking', { immediate: true });
    for (const dir of Object.keys(info.states.walk.dirs)) {
      a.setDirection(dir);
      a.phase = 0;
      const seen = new Set();
      const dt = 1 / 60;
      let t = 0, firstWrap = null;
      const per = lib.info(id).states.walk.cycleSeconds;
      const d = info.states.walk.dirs[dir];
      check(`${id} walk ${dir} exists`, !!d);
      // 0.9 s of 60 fps ticks must visit every frame exactly once per cycle
      const counts = new Array(d.frames).fill(0);
      for (let i = 0; i < Math.round(per * 60); i++) {
        a.update(dt);
        const f = a.currentFrame();
        rectOk(f, 'walk ' + dir);
        counts[f.col]++;
      }
      const used = counts.filter(n => n > 0).length;
      check(`${id} walk ${dir} plays all ${d.frames} frames in one cycle`, used === d.frames, JSON.stringify(counts));
      const lo = Math.min(...counts), hi = Math.max(...counts);
      check(`${id} walk ${dir} frame times even (±1 tick)`, hi - lo <= 1, JSON.stringify(counts));
      check(`${id} walk ${dir} cycle returns to start`, a.phase < 0.02 || a.phase > 0.98, String(a.phase));
      check(`${id} walk ${dir} neutral frames valid`, d.neutral.length > 0 && d.neutral.every(n => n < d.frames));
    }
    // E and W must not be the same drawing
    const e = info.states.walk.dirs.E, w = info.states.walk.dirs.W;
    check(`${id} E and W differ (row or mirror)`, e.row !== w.row || e.mirror !== w.mirror);
  } else {
    a.setState('walking', { immediate: true });
    check(`${id} walking flagged missing (no substitute)`, a.key === null && a.currentFrame() === null);
  }

  // expected resolution per kind of character
  const animatedEmployee = !!(info.states.walk && info.states.idle && info.states.work && info.states.sit);
  const walkOnly = !!info.states.walk && !info.states.idle && !info.states.static;
  const staticOnly = !!info.states.static && !info.states.walk;
  for (const st of ['idle', 'working', 'sitting']) {
    const b = new CharacterAnimator(id, lib);
    b.setState(st, { immediate: true });
    const f = b.currentFrame();
    const r = lib.resolve(id, st);
    if (animatedEmployee) check(`${id} ${st} uses its own animation`, !!f && !r.degraded, JSON.stringify(r));
    else if (walkOnly) {
      if (st === 'idle') check(`${id} idle is its own neutral walk frame (flagged substitute)`, !!f && r.key === 'walk' && r.degraded && b.hold);
      else check(`${id} ${st} is flagged missing (no animation, no substitute)`, f === null && r === null);
    } else if (staticOnly) check(`${id} ${st} uses its static pose (flagged substitute)`, !!f && r.key === 'static');
    if (f) for (let i = 0; i < 120; i++) { b.update(1 / 30); rectOk(b.currentFrame(), st); }
  }
}

// ── 4. transitions ──
{
  const id = 'emp_barber';
  const a = new CharacterAnimator(id, lib);
  a.setState('walking', { immediate: true });
  a.setDirection('E');
  for (let i = 0; i < 20; i++) a.update(1 / 60);
  const before = a.phase;
  a.setDirection('W');
  check('direction change keeps walk phase', a.phase === before);
  check('direction change starts a short fade', !!a.fade);
  for (let i = 0; i < 20; i++) a.update(1 / 60);
  check('fade ends', a.fade === null);

  a.setState('idle');
  check('walking->idle does not switch instantly', a.key === 'walk' && !!a.pending);
  let ticks = 0;
  while (a.pending && ticks < 200) { a.update(1 / 60); ticks++; }
  check('walking->idle completes within the step limit', !a.pending && a.key === 'idle', `${ticks} ticks`);
  check('walking->idle waits at most 0.6 cycle', ticks / 60 <= 0.9 * 0.6 + 0.05, `${(ticks / 60).toFixed(2)}s`);
  check('transition began a cross-fade', !!a.fade);

  a.setState('walking');
  a.setState('idle');
  a.setState('walking');
  check('re-requesting walk cancels the stop', a.key === 'walk' && !a.pending);

  // sitting: sit down plays the sequence, stand up plays it backwards, then continues
  const s = new CharacterAnimator('emp_kota_cook', lib);
  s.setState('sitting', { immediate: true });
  check('sit starts with the sit-down sequence', s.seat.mode === 'sitting-down');
  const seq = [];
  for (let i = 0; i < 60; i++) { s.update(1 / 30); const f = s.currentFrame(); if (seq[seq.length - 1] !== f.col) seq.push(f.col); }
  const sit = lib.info('emp_kota_cook').states.sit;
  const expected = [...sit.transition, sit.seated[0]].filter((v, i, arr) => i === 0 || v !== arr[i - 1]);
  check('sit-down visits the transition frames in order then holds seated', JSON.stringify(seq) === JSON.stringify(expected), JSON.stringify(seq) + ' vs ' + JSON.stringify(expected));
  check('sit ends seated', s.seat.mode === 'seated' && sit.seated.includes(s.currentFrame().col));
  s.setState('idle');
  check('leaving a seat plays stand-up first', s.seat.mode === 'standing-up' && s.state === 'sitting');
  for (let i = 0; i < 60; i++) s.update(1 / 30);
  check('stand-up finishes in idle', s.state === 'idle' && s.key === 'idle', s.state + '/' + s.key);

  // no-transition sit (car wash) goes straight to seated
  const c = new CharacterAnimator('emp_car_wash_attendant', lib);
  c.setState('sitting', { immediate: true });
  check('sit without a transition is seated at once', c.seat.mode === 'seated');
  c.setState('idle');
  check('and leaves without a stand-up sequence', c.state === 'idle');
}

// ── 5. business cast: every referenced character exists; animated flags correct ──
for (const [biz, cast] of Object.entries(BUSINESS_CAST)) {
  check(`${biz} employee exists`, lib.has(cast.employee));
  check(`${biz} employee has all four states`, ['idle', 'working', 'sitting', 'walking'].every(s => lib.resolve(cast.employee, s) && !lib.resolve(cast.employee, s).degraded) , cast.employee);
  for (const id of cast.staticEmployees) check(`${biz} static employee ${id} exists`, lib.has(id));
  for (const id of Object.keys(cast.customers)) check(`${biz} customer ${id} exists`, lib.has(id));
}

// ── 6. no walk cycle was lent between different people ──
{
  const sheets = new Map();
  for (const id of lib.ids()) {
    const w = lib.info(id).states.walk;
    if (!w) continue;
    check(`unique walk atlas ${id}`, !sheets.has(w.image));
    sheets.set(w.image, id);
  }
  check('walk atlases are per character folder', [...sheets.entries()].every(([img, id]) => img.startsWith(id + '/')));
}

// ── 7. eight-direction walk (Kota food-joint staff) ──
{
  const D8 = (dx, dy, prev) => dirFromDelta8(dx, dy, prev);
  const moves = { '1,0': 'SE', '0,1': 'SW', '-1,0': 'NW', '0,-1': 'NE', '1,1': 'S', '-1,-1': 'N', '1,-1': 'E', '-1,1': 'W' };
  for (const [k, want] of Object.entries(moves)) {
    const [dx, dy] = k.split(',').map(Number);
    check(`8-dir tile move (${k}) is ${want}`, D8(dx, dy) === want, D8(dx, dy));
    check(`8-dir tile move (${k}) is ${want} from any previous view`, DIRS8.every(p => D8(dx, dy, p) === want));
    check(`8-dir (${k}) is scale-free`, D8(dx * 0.013, dy * 0.013) === want);
  }
  check('8-dir zero delta keeps previous', D8(0, 0, 'NW') === 'NW');
  // 30° off the SE centre: past the 22.5° edge but inside the hysteresis band
  const a = Math.PI / 4 + Math.PI / 6, u = Math.cos(a), v = Math.sin(a);
  const tdx = (u + v) / 2, tdy = (v - u) / 2;
  check('8-dir hysteresis holds near a sector edge', D8(tdx, tdy, 'SE') === 'SE' && D8(tdx, tdy, null) === 'S');

  const FJ = {
    emp_kota_fj_cook_cap: 'kota_line_cook', emp_kota_fj_cook_headwrap: 'kota_line_cook',
    emp_kota_fj_prep_gloves: 'kota_prep', emp_kota_fj_prep_braids: 'kota_prep',
    emp_kota_fj_cashier_m: 'kota_cashier', emp_kota_fj_cashier_f: 'kota_cashier',
    emp_kota_fj_kitchen_beanie: 'kota_kitchen_hand', emp_kota_fj_kitchen_scarf: 'kota_kitchen_hand',
  };
  for (const id of Object.keys(FJ)) {
    const info = lib.info(id);
    const w = info && info.states.walk;
    check(`${id} has its own eight-direction walk`, hasEightDirs(w) && w.image === id + '/walk.png');
    if (!w) continue;
    check(`${id} eight rows, six frames, none mirrored`, DIRS8.every(d => w.dirs[d].frames === 6 && !w.dirs[d].mirror)
      && new Set(DIRS8.map(d => w.dirs[d].row)).size === 8);
    check(`${id} keeps its static fallback`, !!info.states.static);
    const an = new CharacterAnimator(id, lib);
    an.setState('walking', { immediate: true });
    for (const [k, want] of Object.entries(moves)) {
      const [dx, dy] = k.split(',').map(Number);
      an.face(dx, dy);
      const f = an.currentFrame();
      check(`${id} moving (${k}) plays row ${want}`, an.dir === want && f.row === w.dirs[want].row && f.key === 'walk');
    }
    // stopping: the step finishes, then the character stands in its own static pose
    an.setState('idle');
    for (let i = 0; i < 120; i++) an.update(1 / 60);
    check(`${id} stops on its static pose`, an.key === 'static' && an.currentFrame().atlas === info.states.static);
    const ph = an.phase;
    for (let i = 0; i < 60; i++) an.update(1 / 60);
    check(`${id} walk does not advance while standing`, an.phase === ph);
    // a walk atlas that fails to load: its own static pose, never someone else's
    const lib2 = new CharacterLibrary();
    lib2.setData(data); lib2.warnOnce = () => {};
    lib2.images.set(w.image, { img: null, ok: false, failed: true });
    lib2.images.set(w.imageHalf, { img: null, ok: false, failed: true });
    const an2 = new CharacterAnimator(id, lib2);
    an2.setState('walking', { immediate: true });
    const sub = an2._standInFrame('walk');
    check(`${id} failed walk falls back to its own static`, !!sub && sub.atlas === info.states.static && sub.atlas.image.includes(id));
  }
}
// a four-direction character is unaffected
{
  const id = lib.ids().find(i => lib.info(i).states.walk && !hasEightDirs(lib.info(i).states.walk));
  const an = new CharacterAnimator(id, lib);
  an.setState('walking', { immediate: true });
  an.face(1, 0);
  check('four-direction character keeps the 4-view mapping', an.dir === 'E');
}

console.log('\nstate matrix (key used; * = substitute; - = none)');
console.log('id'.padEnd(36) + 'idle'.padEnd(9) + 'working'.padEnd(9) + 'sitting'.padEnd(9) + 'walking');
for (const r of matrix) console.log(r.id.padEnd(36) + r.idle.padEnd(9) + r.working.padEnd(9) + r.sitting.padEnd(9) + r.walking);
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { for (const f of failures.slice(0, 40)) console.log('FAIL ' + f); process.exit(1); }
