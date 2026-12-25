# Spaza premises levels

The spaza grows in five premises levels. Each level is a real investment: it costs cash, needs total takings, and changes the shop's size, shelf space, customer traffic and running costs. The level is saved (`G.empire.businesses.spaza_shop.level`, save version 5).

## Levels

| Level | Title | Customers | Room on the lot | Cost | Needs total takings | Effects (replace the previous level's) | Picture |
|---|---|---|---|---|---|---|---|
| 1 | Small spaza | Buy at the window | 3×2 kiosk (`spaza_kiosk`) | comes with the purchase | – | – | Cut-away scene `spaza_small` |
| 2 | Improved spaza | Buy at the window | 3×2 kiosk | R5,000 | R8,000 | storeroom and shelves ×1.25, traffic ×1.2, R5 a day | Cut-away scene `spaza_improved` (closed and stocked pictures retouched) |
| 3 | Mini supermarket | Walk in | 7×5 shop (`spaza`) | R20,000 | R25,000 | ×1.75, ×1.75, traffic ×1.6, 6 inside, R30 a day | Procedural room with prop sprites (mini-market art carries brand marks) |
| 4 | Mini supermarket (improved) | Walk in | 7×5 shop | R15,000 | R50,000 | ×2.25, ×2.25, traffic ×2, 8 inside, 18 on the map, R40 a day | As level 3 |
| 5 | Supermarket | Walk in | 8×7 market (`spaza_market`) | R50,000 | R100,000 | ×3.5, ×3.5, traffic ×3, 12 inside, 24 on the map, R90 a day | Procedural room (supermarket stocked art carries brand marks) |

Bigger premises also sell more: products with a `minLevel` (`SPAZA_BUSINESS.products`) are stocked, ordered and bought only from that level. Level 2 adds maize meal and pilchards, level 3 adds toiletries and nappies, and level 5 adds fresh vegetables and frozen chicken (which needs the drinks fridge). Workstation places also grow with the level: places behind the counter go 2 → 3 at level 3 and 4 at level 5, and level 5 adds a second till (`docs/WORKFORCE.md`). The Growth panel compares levels before you pay (`docs/GROWTH.md`).

Levels are defined in the catalogue (`premises[]` in `src/business-catalog.js`). The rules are pure functions in `src/business-registry.js` (`premisesLevel`, `applyPremises`, `premisesUpkeepPerDay`, `premisesUpgradeCheck`). `resolveBusinessDef` in `src/empire.js` applies the premises level first, then the owned upgrades, so the ledger, customers and costs all see the same capacities.

An upgrade is refused when the business is not owned, already at the top level, not opened yet, short of the takings requirement, or short of cash; the panel shows the reason. One level is bought at a time (`upgradePremises` in `src/ownership.js`). The cost is logged (`kind: 'premises'`) and counted in the business's invested amount and value.

## The building

The premises is one room (`shopfront`, `premisesOf: 'spaza_shop'`) whose footprint and theme follow the level (`plan.premisesLayouts` in `src/world-config.js`). When the level changes, `syncPremisesLayout` rebuilds the room in place (`rebuildRoom` in `src/map.js`). The room keeps its id, and a paid upgrade restarts construction, so the builders' scaffold shows and no customers come until the work is done. Customers inside are sent away, and everyone left on the footprint steps onto a free tile. Staff go back to their posts in the new room. On load, the room is rebuilt from the saved level.

## Cut-away scenes

A room whose theme names a `scene` is drawn from the owner's cut-away art instead of the procedural floor and walls (`src/renderer/scene.js`, `src/scene-config.js`). The scene is registered on the tile grid by its floor corners (level 1: 3×2 tiles). Walkability and positions are still the tile grid's. The art is presentation only.

| State | When |
|---|---|
| `exterior` | Not owned yet, or closed (nobody inside is drawn) |
| `empty` | Owned, but the equipment is not all bought or the shelves are below 20% full |
| `stocked` | Every item of equipment bought and the shelves at least 20% full |

The images are exported from the masters by `tools/asset-audit/p7-scenes-export.py` into `assets/world/scenes/` (shared crop and scale, so the three states swap in place). People inside the room are drawn on the cut-away, then the shop front and side wall (`foreground` polygons, window cut out) are redrawn over them, so staff show through the window and customers outside stand in front. A piece with a `depth` (room-local x + y) is drawn over only the people behind that line, so a scene can layer several pieces (the Kota food joint's counter and window front); pieces without one go over everyone. `slabTiles` places the picture in a smaller box than the room when the art's floor is smaller (see `src/scene-config.js`). Until every image of a scene has loaded, the room falls back to procedural drawing.

### Level 1 service

The kiosk has no aisles. Staff stand at the two work tiles behind the counter (row 1 inside), and its customer tiles are on the pavement row in front of the window. **Not done yet (stage 3):** customers still use the shared shop flow, so they walk to the kiosk's door tile and queue on its floor before paying. Window-only service, with the queue on the pavement, comes next.

## Limits

- Level 2 is drawn from the owner's level 2 art: the empty cut-away as supplied, and copies of the closed exterior and stocked cut-away with the Heart freezer logo, the cola script on the cold-drinks sign and the IWISA bags painted out (`tools/asset-audit/p10-retouch.py`, approved by the owner). Levels 3–5 have clean art for some states only; a stage with a branded picture keeps the current art until a clean version is supplied (`docs/BUSINESS_ART_AUDIT.md`, `docs/TRADEMARK_REPLACEMENTS.md`).
- The level 1 empty cut-away already shows shelf frames and the counter (as supplied).
- A larger room needs free land on the lot: the 7×5 and 8×7 footprints were chosen to fit the spaza plot.
