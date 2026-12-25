# Spaza shop interior

How the spaza interior is built from the supplied prop artwork, how it is drawn and depth-sorted, what is and is not wired to gameplay, and what is still missing.

## 1. Approach

The interior is a **theme** over the existing `shopfront` room type. The theme replaces the room's floor and wall colours, its furniture layout, its staff tiles and its customer tiles. The room key, size, cost, unlock rules, sales maths, visitor flow and AI CEO behaviour are unchanged, because they are all keyed on `shopfront`.

- `src/interior-config.js` holds `PROP_TYPES` (one per prop image), `INTERIOR_THEMES.spaza` (layout) and `ACTIVE_INTERIOR_THEMES` (`shopfront → spaza`).
- `src/map.js` `getRoomDef()` returns the base room definition merged with the active theme. To get the original fashion shopfront back, remove the `shopfront` entry from `ACTIVE_INTERIOR_THEMES`. The original layout in `config.js` is untouched.
- `src/renderer/props.js` draws prop sprites. `src/renderer/furniture.js` calls it for prop types and falls back to an existing procedural shape if the image is not ready.
- Room name, icon and speech lines still read as the fashion shopfront. The rebrand is Milestone 1 work.

## 2. Assets

### Integrated (11)

Source folder: `monetise-ikasi-artwork/environment/props/spaza-interior/`. The originals are read only and never modified.

| Prop type | Source file | Role (metadata only) |
|-----------|-------------|----------------------|
| `spaza_drinks_fridge` | `Commercial_drinks_refrigerator_g__41b2ef9a_2K.png` | cold_display |
| `spaza_chest_freezer` | `Chest_freezer_game_prop_illustra__5ffdd88e_2K.png` | cold_display |
| `spaza_wall_shelves` (×2) | `Wall-mounted_product_shelves_ill__b80c238e_2K.png` | stock_display |
| `spaza_display_rack` | `Spaza_shop_product_display_rack_867e70c3_2K.png` | stock_display |
| `spaza_snack_rack` | `Hanging_snack_display_rack_a4d8ec91_2K.png` | stock_display |
| `spaza_bread_rack` | `Bread_display_basket_game_prop_3a44f75e_2K.png` | stock_display |
| `spaza_water_rack` | `Water_bottle_storage_rack_a8714c3a_2K.png` | stock_display |
| `spaza_soda_crates` | `Stacked_soda_crates_game_prop_11154e56_2K.png` | storage |
| `spaza_storage_boxes` | `Storage_boxes_game_prop_illustra__3d71916d_2K.png` | storage |
| `spaza_weighing_scale` | `Shop_weighing_scale_illustration_2e1c90ab_2K.png` | service_tool |
| `spaza_shopping_baskets` | `Colorful_plastic_shopping_basket__268f03c4_2K.png` | customer_aid |

### Missing (no artwork exists)

- **Counter and till.** The existing procedural `register` (counter plus till) stays as the payment point.
- **Interior background or back-wall art.** The floor and walls are the procedural tile floor and walls, recoloured.
- **Doors and windows.** The procedural doors and back-wall windows and posters are kept.
- **Other side views.** Every prop is a single front-facing view.

### Present but not used

- `monetise-ikasi-artwork/environment/props/Game_props_for_business_tycoon_4dea4a96.png`: a shared sheet of outdoor props. It needs manual slicing and none of it is interior furniture.
- `monetise-ikasi-artwork/products/Spaza_shop_product_icon_collection.png`: product icons for a future stock UI, not room furniture.

## 3. Export

`python3 tools/asset-audit/p5-props-export.py` (needs Pillow and numpy) reads the originals and writes `assets/world/props/`:

- `<id>.png`: trimmed, original transparency kept (soft baked shadows included), resized with LANCZOS so the solid object is 300 px tall.
- `<id>@small.png`: the same, 100 px tall.
- `props.json`: per prop, the image size, the **anchor** (horizontal centre and bottom of the solid object, alpha > 200, so dangling parts and soft shadows do not skew it) and the solid height, plus a `build` hash over all images.

Re-run the script after replacing any source image. The runtime only reads `assets/world/props/`.

## 4. Layout (room-local, 7 × 5, rotation 0)

```
        lx: 0         1        2        3       4        5        6
ly 0   fridge      shelves  shelves   (door)  snacks   water     ·
ly 1   freezer        ·      STAFF      ·     STAFF    STAFF     ·
ly 2   (door)         ·      rack       ·     TILL+   CUST     (door)
                                              scale
ly 3   bread        boxes   baskets   CUST     CUST    crates     ·
ly 4      ·           ·        ·     (door)     ·        ·        ·
```

- Top (ly 0) and left (lx 0) are back walls. Bottom and right are see-through front walls, so no props stand there.
- The middle of each edge is kept free because a door opens there when a corridor runs along it. A walk-through check from all four doors reaches every free tile, every staff tile and every customer tile.
- Staff stand behind the counter (`workTiles`: (4,1), (5,1), (2,1)). Customers wait in front of it (`customerTiles`: (4,3), (5,2), (3,3)).

## 5. Drawing, layering and depth sorting

Nothing changes in the render order (`src/renderer/index.js`): floor, then back walls, then **one depth-sorted list** of furniture, agents and visitors (key `x + y`, then `y`, then list order), then front walls (see-through), then effects.

Props are ordinary furniture entries in that list, so a person in front of the counter draws over it and a person behind it is hidden by it. For this to line up:

- The **anchor** of each prop sits at the tile centre (where people's feet are drawn), nudged slightly toward the front of the tile.
- **Height** is set relative to a standing character (`CHARACTER_HEIGHT_PX`), so props and people stay in proportion at every zoom.
- **Wall props** (`wall: true`) on a back-wall tile are pushed back by `PROP_WALL_PUSH` tiles so they stand against the wall. The push is rotated with the room.
- **Lifted props** (`lift`) are drawn higher up: the snack rack hangs, the wall shelves are mounted, and the scale sits on the counter.
- The scale shares the till's tile and is listed after the till, so the stable sort draws it on top.
- Props without a baked shadow get a light contact-shadow ellipse.

### Loading and performance

- `props.json` is fetched once (uncached) on the first draw. Images are requested lazily with `?v=<build>`, so a stale cached image cannot be paired with new anchors.
- The 100 px copy always loads first. The 300 px copy is requested only when a prop is drawn larger than the small copy can show cleanly, so zoomed-out and phone views never download the full set.
- All 22 images total about 2 MB.
- Measured on desktop Chrome: the full scene render averages about 1.4 ms per frame with a themed spaza visible.
- If the manifest or an image fails, the prop draws its procedural fallback (`fallback`: `server`, `shelf` or `crate`; the scale has none). The game logs a warning and keeps running. This was tested by hiding `props.json`.

## 6. Prepared for future interaction (not wired)

- Each prop carries a `role` (`cold_display`, `stock_display`, `storage`, `service_tool`, `customer_aid`) and a `label`. **No system reads these yet.** There is no stock, restocking, fridge, or customer-picks-from-shelf behaviour.
- The till is the existing `register`. It keeps `interactive: true` and `configKey: 'pricing_strategy'`, so clicking it opens the same pricing settings as before, and the AI CEO still finds it. It is also tagged `role: 'payment_point'` for later use.
- `customerTiles` / `room.customerPositions` are live: customers in a room with no chairs now go to the counter front before falling back to staff tiles or the room centre. Customers do not yet check whether a tile is taken (same as before).

## 7. Known limitations

- **Rotated rooms (R key).** Props follow the game's rotated back walls. At some rotations those are the near walls, so front-facing art ends up on a near wall. The art is not mirrored. The AI CEO always builds at rotation 0.
- No counter or till artwork; see §2.
- Room label "Shopfront", its fashion icon and fashion speech lines remain until the Milestone 1 rebrand.
- Back-wall posters and windows are still procedural.
