# Township world

The first playable township around the player's spaza shop. The office floor plans are replaced (not deleted) by one township plan; the spaza interior, economy, progression, hiring and building rules are unchanged.

Switch: `TOWNSHIP_WORLD.enabled` in `src/world-config.js`. `false` restores the random office plans, the full company picker and the office entrance marker.

## What is in the world

| Part | Where (tiles, x / y) | Notes |
|---|---|---|
| Player's spaza lot (owned) | 24–38 / 22–32 | Prebuilt spaza (shopfront room with the spaza theme, 7×5 at 25,28), lobby at 33,30 (kept for its tiles, where staff arrive and the office game's founder is parked, but not drawn: `plan.hiddenRooms`), yard path along x = 32. The founder ("You") has no job in the township, so it is not drawn, tapped, listed under Employees or moved (`ownerOnMap: false`, `isHiddenAgent`). The rest of the lot is free for the normal Build flow. |
| Back yard (expansion) | 24–38 / 15–21 | The existing land-purchase system (cost 2000). Buying it lays its own path (x = 32) to School Street. |
| Main Road | y = 33–35, full width | Corridor tiles: staff and customers walk on it. Zebra crossing at the junction. |
| Taxi Route | x = 21–23, full height | Crossroads with School Street at the north. |
| School Street | y = 12–14, full width | Road with grass verges. |
| Taxi stop (landmark) | 24–29 / 36–41 | Parking bays, paving, stop sign, benches, bin; vendors (drinks, fruit, sweets, crates, coolers) beside it. |
| Homes (10) | north block and south-west block | 3 designs (brick, walled family home, corrugated iron), some mirrored; water tanks, fences, bins, planters, yard clutter. |
| Vacant plots (available) | 15–20 / 27–32 and 40–48 / 25–32 | Future business space. |
| Kota shop site (locked) | 25–32 / 4–11 | Pale preview of the kota shop art. Becomes *available* at 25,000 total revenue. |
| Barber shop site (locked) | 34–41 / 4–11 | Pale preview of the barber art. Becomes *available* at 75,000 total revenue; once the Barber Shop is bought its procedural premises replace the art (`docs/BARBER_BUSINESS.md`). |
| Repairs kiosk | 43–46 / 8–11 | A neighbour's business (decoration). |
| Street furniture | 62 props | Streetlights, power poles, acacia and jacaranda trees, signs, braai spot, barriers, tyres, pallet. |

Every building and prop stands on a tile that is not walkable, so nobody walks through them. `node tools/township-layout-check.mjs` checks the layout: everything inside the map, no overlaps, every prop has a type, the lot and back yard touch a road, and all roads and paths form one connected network.

## Plots and statuses

- **Owned** (green outline, tick badge): the spaza lot.
- **Available** (amber dashed outline, pulsing; unlock badge): land for a future business.
- **Locked** (grey dashed outline, dimmed; lock badge): opens when its condition is met. A toast announces it (`updateWorld()`, checked with the UI refresh).

Buying a plot and opening a second business are **not implemented**; the info card says so. Statuses live in `G.world.plots` (plain data, ready for save/load).

## Interaction

- **Camera:** drag to pan (mouse or one finger), mouse wheel or two-finger pinch to zoom (0.4–2.5, around the fingers' midpoint), arrow keys. The view cannot be dragged off the map. Pointer Events (`src/engine.js`); the canvas has `touch-action: none`.
- **Tap / click** (moves under 8 px mouse, 14 px touch): build mode, expansion land, interactive furniture and staff keep their priority; then a building, plot or landmark is selected. Tapping empty ground clears the selection.
- **Selection:** white outline on the ground plus an info card (top left, 40 px close button): title, status chip, description, plot size, art thumbnail. Read-only.
- **Hover** (mouse/pen only): soft outline and pointer cursor.
- **Start:** the camera opens on the spaza (zoom 1.1; 0.85 when the shorter screen side is under 500 px). The company picker offers only the spaza (`fashion_retail` type with spaza copy). The prebuilt spaza is charged its normal build cost (1200) when the game starts and counts as the first room for the tutorial.

## Rendering

- **Ground:** one cached top-down canvas (48 px per tile, map plus a 3-tile margin) built once from the ground tiles: dirt from the plain corners of `tile_25` (random rotation/flip per tile), roads in 3×3 blocks (`tile_01`–`03`, `13`, `14`; rotated for the Taxi Route), crossings (`tile_22` zebra, `tile_11`), taxi bays (`tile_18`, `tile_20`) and paving (`tile_21`, `tile_23`). It is drawn each frame with one `drawImage` through the 2:1 isometric transform. Yard paths (non-road corridors) are filled with paving from the centre of `tile_23`, clipped to their tiles. Road and empty-lot tiles skip the old procedural fill.
- **Buildings:** scaled so the measured ground slab (left and right corners) spans the footprint's left and right corners; the base sits on the front corner. Each building is cut into one vertical strip per isometric column, and each strip is depth-sorted with the front tile of its column, so a person behind a house is hidden and a person in front of it is drawn over it (checked in the browser). Small copies (300 px wide) are used up to about zoom 1.1, full copies (720 px) above.
- **Props:** height set as a multiple of a standing character (`propTypes`), anchored at the tile centre like interior props, optional contact shadow.
- **Locked-site previews:** greyscale, lightened copies drawn at 62 % opacity, built once.
- **Badges:** status icons `assets/ui/controls/{tick,unlock,lock}.png` with the plot name and status (text hidden below zoom 0.55).
- **Culling:** off-screen buildings, strips and props are skipped. Mirrored and preview copies are cached.
- **Failure:** a missing manifest or image hides that object; missing ground tiles fall back to the old floor drawing. Nothing throws.

## Files

| File | Role |
|---|---|
| `src/world-config.js` | Layout, roads, plots, buildings, props, prop heights, start camera, player-facing copy |
| `src/world.js` | Township plan, roads and paths as corridors, prebuilt spaza, plot statuses and unlocks, tile lookup, selection, info text |
| `src/renderer/world.js` | Ground, yard paths, plot overlays, building strips, props, badges, hit-testing |
| `src/ui/world-panel.js` | Info card |
| `src/format.js` | `formatMoney()` using `CURRENCY_SYMBOL` (`src/config.js`, still `$`) |
| `assets/world/township/` | `township.json` (sizes, slab and anchor measurements, build hash), building and prop images (full and `@small`) |
| `tools/asset-audit/p6-township-export.py` | Makes the township images and `township.json` from the originals (read-only) |
| `tools/township-layout-check.mjs` | Layout validation (Node, no dependencies) |

Changed: `src/engine.js` (Pointer Events, pinch, camera bounds, `centerOn`), `src/floorplan.js` (`initFloorPlan` accepts a plan object), `src/main.js` (township start, picker, click order, expansion paths), `src/renderer/{index,floor,effects}.js`, `src/ui/build-panel.js` (expansion paths), `src/ui/equipment-panel.js` (closes on `pointerdown`, so taps work), `src/game.js` (`G.world`), `index.html` (info card CSS), `sw.js` (precache, cache `v0.9`).

## Assets

**Used:** `assets/world/ground/tile_01, 02, 03, 11, 13, 14, 18, 20, 21, 22, 23, 25`; `assets/world/buildings/{kota_shop,barber_shop}.png` (and `spaza_l1` as the info-card picture); three houses and the repairs kiosk from `monetise-ikasi-artwork/buildings/`; 32 props cut from `environment/props/Game_props_for_business_tycoon_4dea4a96.png`; `assets/ui/controls/{tick,unlock,lock,close}.png`.

**Missing or blocked** (see `TRADEMARK_REPLACEMENTS.md`):
- Taxi rank and all vehicles: brand badges, so there are no taxis or cars. The taxi stop is composed from props and ground tiles.
- Five of the eight houses: JoJo/DStv marks. The three used houses are *review* status and need the owner's check at 100 %.
- Car wash and salon: blocked; not placed.
- Isometric ground tiles, kerbs and pavement edges: the top-down tiles are drawn through a transform, so road edges are soft at high zoom.
- Exterior art for the spaza building at street level: the spaza is the playable room (walls and interior), not the `spaza_l1` sprite.

## Not implemented yet

Buying plots, opening the kota/barber/other businesses, taxis and arrivals, night lighting, save/load of the world state, and walk-in customers arriving along the roads (customers still appear at the spaza lobby door, which keeps sales timing and the economy unchanged).
