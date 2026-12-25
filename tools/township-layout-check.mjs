// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — township layout check (dev tool, Node, no deps)
//  Verifies src/world-config.js against the map: everything inside
//  the map, no building or prop on a road, the player's lot, an
//  expansion, another building or another prop, buildings only on
//  their own plot, and the lot reachable from the road network.
//    node tools/township-layout-check.mjs
// ═══════════════════════════════════════════════════════════════

import { TOWNSHIP_WORLD as T } from '../src/world-config.js';

const MAP_W = 50, MAP_H = 44;
const errors = [];
const grid = Array.from({ length: MAP_H }, () => new Array(MAP_W).fill(null));

function claim(x, y, owner, allow = () => false) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) { errors.push(`${owner} outside the map at ${x},${y}`); return; }
  const cur = grid[y][x];
  if (cur && !allow(cur)) errors.push(`${owner} overlaps ${cur} at ${x},${y}`);
  else if (!cur) grid[y][x] = owner;
}

function rect(r, owner, allow) {
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) claim(x, y, owner, allow);
}

for (const road of T.roads) {
  for (let i = 0; i < (road.axis === 'x' ? MAP_W : MAP_H); i++) {
    for (let l = 0; l < T.blockSize; l++) {
      const x = road.axis === 'x' ? i : road.at + l;
      const y = road.axis === 'x' ? road.at + l : i;
      if (x < MAP_W && y < MAP_H) claim(x, y, 'road:' + road.id, c => c.startsWith('road:'));
    }
  }
}
rect(T.plan.lot, 'lot');
for (const e of T.plan.expansions) rect(e, 'expansion:' + e.id);
const solid = new Set();
for (const p of T.plots) if (p.id !== 'lot_spaza') rect(p, 'plot:' + p.id);
for (const b of T.buildings) {
  rect(b, 'building:' + b.id, c => b.plot && c === 'plot:' + b.plot);
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) solid.add(x + ',' + y);
}
for (const l of T.landmarks) rect(l, 'landmark:' + l.id);
for (const [sprite, x, y] of T.props) {
  if (!T.propTypes[sprite]) errors.push(`prop ${sprite} has no propTypes entry`);
  claim(x, y, 'prop:' + sprite, c => c.startsWith('landmark:'));
  if (solid.has(x + ',' + y)) errors.push(`prop ${sprite} inside a building at ${x},${y}`);
}

// Walkable network: roads + plan corridors + lot rooms are placed at runtime;
// here we only check that the lot and the expansion touch a road or a path.
const walk = new Set();
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (grid[y][x]?.startsWith('road:')) walk.add(x + ',' + y);
for (const [x1, y1, x2, y2] of [...T.plan.corridors, ...T.plan.expansions.flatMap(e => e.corridors || [])]) {
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) walk.add(x + ',' + y);
}
function touches(r) {
  for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) if (walk.has(x + ',' + y)) return true;
  return false;
}
if (!touches(T.plan.lot)) errors.push('lot does not touch a road or path');
for (const e of T.plan.expansions) if (!touches(e)) errors.push(`expansion ${e.id} does not touch a road or path`);
// Connected components of the walkable set (4-neighbour).
const seen = new Set(); let parts = 0;
for (const k of walk) {
  if (seen.has(k)) continue;
  parts++;
  const stack = [k]; seen.add(k);
  while (stack.length) {
    const [x, y] = stack.pop().split(',').map(Number);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = (x + dx) + ',' + (y + dy);
      if (walk.has(n) && !seen.has(n)) { seen.add(n); stack.push(n); }
    }
  }
}
if (parts !== 1) errors.push(`walkable network has ${parts} separate parts`);

const dwellings = T.buildings.filter(b => b.sprite.startsWith('house_')).length;
console.log(`roads ${T.roads.length}, plots ${T.plots.length}, buildings ${T.buildings.length} (${dwellings} homes), props ${T.props.length}`);
if (errors.length) { console.log(errors.join('\n')); process.exit(1); }
console.log('layout OK');
