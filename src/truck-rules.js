// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Delivery truck rules (pure)
//  Where each delivery's truck is at a moment in trading time (hours,
//  procurement-rules.js tradingTime), from the delivery's stop time alone.
//  No state: the renderer asks every frame (renderer/trucks.js).
//  docs/PROCUREMENT.md
// ═══════════════════════════════════════════════════════════════

// The truck's day: sets off (depart), parks (arrive = the delivery's stop),
// pulls out (leave) and is gone. placedT: when the order was placed, so a
// truck never sets off before it was ordered; it then starts nearer.
export function truckTimes(stopT, placedT, cfg) {
  const travel = cfg.approachTiles / cfg.tilesPerHour;
  const depart = Math.max(placedT ?? -Infinity, stopT - travel);
  const leave = stopT + cfg.unloadHours;
  return { depart, arrive: stopT, leave, gone: leave + travel };
}

// When the order is shown as on the way: once its truck sets off, or when
// its window opens if that is earlier.
export function onTheWayFrom(stopT, placedT, windowOpenT, cfg) {
  return Math.min(windowOpenT, truckTimes(stopT, placedT, cfg).depart);
}

// Parking slot per delivery: trucks parked at the same business at the
// same time queue back along the road. deliveries: [{ id, businessId, stopT }].
export function assignSlots(deliveries, cfg) {
  const slots = new Map();
  const parked = new Map(); // businessId -> [{ slot, until }]
  for (const d of [...deliveries].sort((a, b) => a.stopT - b.stopT || a.id - b.id)) {
    const list = (parked.get(d.businessId) || []).filter(p => p.until > d.stopT);
    let slot = 0;
    while (list.some(p => p.slot === slot)) slot++;
    list.push({ slot, until: d.stopT + cfg.unloadHours });
    parked.set(d.businessId, list);
    slots.set(d.id, slot);
  }
  return slots;
}

function along(points, dist) {
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i];
    const len = Math.hypot(bx - ax, by - ay);
    if (dist <= len || i === points.length - 1) {
      const f = len > 0 ? Math.max(0, Math.min(1, dist / len)) : 1;
      return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f, dx: bx - ax, dy: by - ay };
    }
    dist -= len;
  }
  return null;
}

function length(points) {
  let n = 0;
  for (let i = 1; i < points.length; i++) n += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return n;
}

// The truck at time t, or null when it is not on the map.
// stop: { x, y, laneY } (procurement-config.js trucks.stops).
// Returns { x, y, facing: '+x' | '+y', alpha, phase }.
export function truckPose(d, slot, t, stop, cfg) {
  const T = truckTimes(d.stopT, d.placedT, cfg);
  if (t < T.depart || t >= T.gone) return null;
  const px = stop.x - slot * cfg.slotTiles;
  const D = cfg.approachTiles;
  const fade = (h) => Math.max(0, Math.min(1, h / cfg.fadeHours));
  let p, phase, alpha = 1;
  if (t < T.arrive) {
    const path = [[px - D, stop.laneY], [px - 1, stop.laneY], [px, stop.y]];
    p = along(path, length(path) - (T.arrive - t) * cfg.tilesPerHour);
    phase = 'arriving';
    alpha = fade(t - T.depart);
  } else if (t < T.leave) {
    p = { x: px, y: stop.y, dx: 1, dy: 0 };
    phase = 'unloading';
  } else {
    const path = [[px, stop.y], [px + 1, stop.laneY], [px + D, stop.laneY]];
    p = along(path, (t - T.leave) * cfg.tilesPerHour);
    phase = 'leaving';
    alpha = fade(T.gone - t);
  }
  if (!p) return null;
  const facing = Math.abs(p.dy) > Math.abs(p.dx) && p.dy > 0 ? '+y' : '+x';
  return { x: p.x, y: p.y, facing, alpha, phase };
}

// Every truck on the map at time t. deliveries: [{ id, businessId, stopT,
// placedT }]: booked orders and delivered ones (for their leaving).
export function trucksAt(deliveries, t, stops, cfg) {
  const slots = assignSlots(deliveries, cfg);
  const out = [];
  for (const d of deliveries) {
    const stop = stops[d.businessId];
    if (!stop) continue;
    const pose = truckPose(d, slots.get(d.id) || 0, t, stop, cfg);
    if (pose) out.push({ id: d.id, businessId: d.businessId, ...pose });
  }
  return out;
}
