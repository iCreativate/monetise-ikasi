# Monetise iKasi — Asset Integration Plan

How illustrated 2D township artwork will plug into the existing Canvas renderer **without** replacing the engine or inventing placeholder art in-repo now.

---

## 1. Current art model

| Layer | Today | Format |
|-------|-------|--------|
| Floor / corridor | Procedural diamonds + patterns in `renderer/floor.js` | Code colours |
| Walls | Procedural strips in `renderer/walls.js` | Code colours |
| Furniture | Switch on `f.type` → `drawBox` / shapes (`furniture.js`) | Code |
| Agents / visitors | Stick figures (`agents.js`) | Code |
| Hire portraits | `assets/team/*.webp` | Raster (UI only) |
| Music | `assets/*.mp3` | Audio |
| Marketing images | `og-image.*`, `screenshot.png` | Raster |

**Implication:** The game already supports raster assets for UI. World rendering is procedural. Integration means teaching the renderer to **prefer a sprite when registered**, else fall back to procedural drawing (keeps the game playable during art production).

---

## 2. Target visual direction

- Detailed, colourful **2D illustrated** township scenes (not photoreal, not low-poly 3D).
- Landscape / horizontal composition; mobile-readable silhouettes.
- Spaza first: painted container/shop, crates, coolers, signage, stoep, street edge.
- Characters: readable at zoom 0.6–1.5; idle + walk cycles if possible.

No placeholder generation in this phase — this plan only defines slots and conventions for when real art arrives.

---

## 3. Recommended asset folder layout (future)

```
assets/
  audio/                 # move existing mp3s here over time
  ui/                    # logos, icons, HUD chips
  world/
    floors/              # tileable or per-tile floor textures
    buildings/           # room shells / façades (by room key + rotation)
    props/               # furniture / stock items (by furniture type)
    characters/          # staff + customer sprite sheets
    vfx/                 # money pops, dust, load-shedding flicker overlays
  portraits/             # hire cards (replace team/)
```

Naming convention (proposed):

```
{category}/{key}[@{rotation}][@{variant}].{webp|png}
character/{role}/{anim}_{dir}_{frame}.webp
```

Prefer **WebP** for size on Android; PNG where alpha edges need fidelity.

---

## 4. Integration architecture (non-breaking)

### 4.1 Asset registry
Add a small module (when implementation starts), e.g. `src/assets/registry.js`:

```text
registerSprite(id, { url, anchor, w, h, slice? })
getSprite(id) → ImageBitmap | HTMLImageElement | null
```

Preload critical set at boot; lazy-load expansions.

### 4.2 Renderer fallback rule
For each draw call:

1. Look up sprite id for entity (`room:shop_counter:rot0`, `prop:fridge`, `agent:cashier:walk:SE:2`).
2. If loaded → `drawImage` with iso anchor offset.
3. Else → existing procedural path.

This allows shipping gameplay before art is complete and swapping assets without rewriting simulation.

### 4.3 Anchor & footprint
- Keep **tile grid** as gameplay truth (`x`, `y`, `w`, `h`).
- Sprites are visual only; collision/walkability stay in `map.js`.
- Anchor: bottom-center of diamond (same as current agent feet / furniture foot).
- Multi-tile buildings: one sprite spanning `w×h`, or composited tiles — prefer single façade sprite per room for illustrated look.

### 4.4 Depth sorting
Keep `depth = x + y`. Sprites must respect the same sort key. Tall façades may need a “sort bias” flag later for stoep overhangs.

### 4.5 Resolution & zoom
- Author art at ~2× (`TILE_W` 64 → draw at 128px tile width) for retina phones.
- Scale with `getZoom()` like today.
- Avoid ultra-fine linework that disappears at zoom 0.4.

---

## 5. Mapping content keys → art slots

### Priority 1 — Vertical slice (spaza)

| Game key | Art slot |
|----------|----------|
| Floor plan start region | Dirt/yard + concrete stoep tiles |
| `lobby` / entrance | Spaza entrance + door |
| New: `counter` / shopfront | Serving counter + till |
| New: `shelves` | Stock shelves |
| New: `coldroom` / fridge prop | Fridge / cooler |
| Corridor | Packed-earth / aisle path |
| Cashier agent | Character sheet |
| Customer visitor | 2–3 civilian variants |
| HUD logo | Monetise iKasi wordmark |

### Priority 2 — Expansion

| Game key | Art slot |
|----------|----------|
| Warehouse / stockroom | Backroom crates |
| Security / gate | Burglar bars, gate |
| Expansion zones | Empty yard overlays |
| Events VFX | Load-shedding dim, rain, crowd |

### Priority 3 — Empire

| Game key | Art slot |
|----------|----------|
| Second businesses | Car wash, salon, etc. |
| Vehicles / deliveries | Bakkie sprite |
| UI panels | Illustrated panel frames |

---

## 6. Animation strategy

| Entity | Minimum viable | Ideal |
|--------|----------------|-------|
| Staff | 4-dir idle + 2-frame walk | 4-dir walk cycle + work pose |
| Customers | Idle + walk | Queue fidget |
| Props | Static | Fridge hum blink / till open |
| World | Static | Ambient dust, shade cycle |

Reuse agent `dir` (0=NE…3=NW) and `frame` already updated in `agent.js` / `visitor.js`.

---

## 7. Audio assets

| Slot | Current | Monetise direction |
|------|---------|---------------------|
| BGM loops | office/jazz/chill/transport mp3 | Township-appropriate licensed tracks when secured |
| SFX | Procedural (`sfx.js`) | Keep procedural; layer sampled till beep / taxi hoot later |
| PWA icons | og-image.jpg reused | Dedicated 192/512 icons |

Do not commit unlicensed music. Keep MIT-compatible or properly licensed audio only.

---

## 8. Pipeline & production notes

1. **Art arrives outside the engine** (designers / contractors) → drop into `assets/world/...`.
2. Register in registry + update `sw.js` `PRECACHE_URLS` for offline.
3. Verify on Android Chrome: memory (decode size), first paint, zoom quality.
4. Keep procedural fallback forever for missing slots (dev convenience).
5. **Do not** block gameplay milestones on full art completion.

### Performance budgets (targets)
- First interactive paint < 3s on mid-range Android on Wi-Fi.
- Keep simultaneous unique textures modest; atlas per category when count grows.
- Cap character variants early (palette swaps > unique meshes).

---

## 9. What this plan deliberately does not do now

- Generate or commit placeholder sprites.
- Change renderer code (await implementation approval).
- Force a move to Spine/DragonBones/Tilemap editors — start with static/webP sheets; escalate only if animation volume demands it.

---

## 10. Acceptance criteria for “art integrated”

- [ ] Spaza vertical slice rooms draw illustrated façades at all 4 rotations used.
- [ ] At least one staff + one customer sprite path works with fallback.
- [ ] Zoom/pan does not clip anchors incorrectly.
- [ ] Offline PWA still loads critical art after first visit.
- [ ] MIT licence retained; third-party art licences documented in `docs/` or NOTICE file when assets land.
