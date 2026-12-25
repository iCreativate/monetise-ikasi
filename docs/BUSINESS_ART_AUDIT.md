# Business art audit and mapping (stage 1)

Re-audit of every business building image after the owner's 19 December 2026 art drop, done before any visual progression work. Each image was opened and viewed, measured (canvas, visible-content bounding box at alpha > 16), and run through the OCR brand sweep twice (`tools/asset-audit/ocr-scan.swift`, normal and `OCR_SCALE=2`). Suspected marks were then checked by eye on full-resolution crops. No original was modified, moved or re-encoded.

All paths are relative to `monetise-ikasi-artwork/`. None of the new files are tracked by git yet.

## 1. What the game shows today

| Business | Township map building | Shop interior (where the business is played) |
|---|---|---|
| Spaza | `assets/world/buildings/spaza_l1.png` from `buildings/spaza/level-1/Spaza Shop 1.png` (key `spaza_l1` in `assets/world/township/township.json`) | Procedural tile room (`shopfront` themed as `spaza`, `src/interior-config.js`) with 11 separate prop sprites from `environment/props/spaza-interior/` and a procedural counter/till. See `SPAZA_INTERIOR.md`. |
| Barber | `assets/world/buildings/barber_shop.png` from `buildings/barber-shop/Barber Shop.png` | Not playable |
| Kota | `assets/world/buildings/kota_shop.png` from `buildings/kota-shop/Kota Shop.png` | Not playable |
| Salon, car wash, shisa nyama | Not drawn (no clean, integrated art) | Not playable |
| Cards and briefing | `assets/brand/businesses/*.jpg` (opaque marketing illustrations, see `BRAND_ASSETS.md`) | |

The owner renamed `barber-shop/Barber Shop.png` to `barber-shop/01. Barber Shop.png`. The bytes are identical (SHA-256 `203b5a48…` matches `art-pipeline/master-checksums.json`). `salon/Hair_salon_storefront.png` moved to `salon/archive/` (checksum `d39c9f11…` unchanged). The exported runtime files are unaffected; only the `source` fields in `township.json` and the checksum list point to the old names.

## 2. What the new images are

Every new business image is a **whole-building illustration on a 2720 × 1530 transparent canvas** (16:9, 1.778). The "interior" versions are **cut-away views of the same building**: the roof and the front corner walls are removed so the inside is visible. They are not floor tiles, backdrops for the current tile room, or separate furniture items.

Within each set the building is drawn at the same position and scale on the canvas. The spaza level 1–3 exteriors and cut-aways all share left edge x = 645 and ground line y = 1384, the mini-market set shares one frame, and so do the supermarket set and the barber set. That means the states of one set can replace each other in place with no re-alignment.

No separate equipment or furniture items (chairs, basins, dryers, fryers, grills, vacuums, shelves, tills) were supplied with this drop. Equipment can only be shown as the whole "empty" or whole "furnished" picture.

## 3. Brand check

Project policy (`TRADEMARK_REPLACEMENTS.md`) keeps any image with a real third-party mark out of the playable build and never edits the master. Under that policy, **14 of the 22 new or renamed business images cannot ship as they are**.

| Mark | Where it was confirmed |
|---|---|
| Coca-Cola wordmark (banners, fridges) | Supermarket exterior, supermarket empty shelves, supermarket stocked; spaza level 3 and 4 exteriors (already blocked) |
| Wall's/Heart ice-cream logo | Spaza level 2 stocked cut-away (full-size crop), level 2–4 exteriors (already blocked); the same freezer stands in front of the mini market and supermarket |
| IWISA (real maize-meal brand) | Spaza level 2 stocked cut-away, bag on the back shelf |
| JoJo (water tanks) | All four mini-market images (OCR on every one) and the car wash (already blocked) |
| DStv (satellite dish) | All three new salon images (OCR plus eye) |

Clean (no mark found by OCR or by eye; not a legal clearance): spaza level 1 exterior and both level 1 cut-aways, spaza level 2 empty cut-away, supermarket empty shell, barber 01–03, kota, shisa nyama, and the new damaged spaza.

## 4. Mapping, image by image

Legend: **Use** = intended use. **Integrated** = drawn in the game today. Content = visible bounding box.

### Spaza

| File | Canvas | Content | What it shows | Business stage | Use | Integrated | Brand | Replaces |
|---|---|---|---|---|---|---|---|---|
| `buildings/spaza/level-1/Spaza Shop 1.png` | 2720×1530 | 1445×1225 | Small yellow spaza, barred serving window, padlocked gate | Small spaza (levels 1–2) | Exterior, map building | **Yes** (`spaza_l1`) | clean | — |
| `buildings/spaza/level-1/interior empty.png` | 2720×1530 | 1403×1193 | Same building cut away; bare walls, empty shelf frame, no stock, no till | Small spaza, bought but not equipped or stocked | Full-building cut-away | No | clean | Procedural empty room |
| `buildings/spaza/level-1/interior stocked-up.png` | 2720×1530 | 1403×1193 | Same cut-away; full shelves, till and scale on the counter, white chest freezer, crates, price list | Small spaza, equipped and stocked | Full-building cut-away | No | clean | Procedural room + 11 props |
| `buildings/spaza/level-2/Spaza Shop 2.png` | 2720×1530 | 1463×1225 | Bigger spaza: cage gate, awning, solar panel, satellite dish | Small spaza, improved | Exterior | **Yes** (retouched copy, scene `spaza_improved`) | Heart freezer (painted out of the copy) | — |
| `buildings/spaza/level-2/Spaza_Shop_2.png_25e0ed3a.png` | 2720×1530 | 1414×1208 | Level 2 cut-away; empty wooden shelving, serving window, cage | Small spaza (improved), not stocked | Full-building cut-away | **Yes** (scene `spaza_improved`) | clean | — |
| `buildings/spaza/level-2/Spaza_Shop_2.png_42887c6e.png` | 2720×1530 | 1414×1208 | Level 2 cut-away; stocked shelves, freezer, crates | Small spaza (improved), stocked | Full-building cut-away | **Yes** (retouched copy, scene `spaza_improved`) | **IWISA, Heart** (painted out of the copy) | — |
| `buildings/spaza/level-3/Spaza Shop 3.png` | 2720×1530 | 1493×1225 | "Spaza Shop & Convenience Store": walk-in door, solar, ATM, fridge, produce | Between spaza and mini market | Exterior | No (blocked) | Coca-Cola-style fridge, Heart | — |
| `buildings/spaza/level-3/mini market/Recreate_mini_supermarket_layout_c835b89c.png` | 2720×1530 | 2399×1339 | "Spaza Mini Supermarket" exterior: glass doors, trolleys, ATM, gas cage | Mini supermarket (levels 3–4) | Exterior | No | **JoJo**, red bottle fridge, Heart | `spaza_l1` |
| `buildings/spaza/level-3/mini market/make_the_store_to_be_3140bb8d.png` | 2720×1530 | 2399×1327 | Mini market cut-away; empty shell (walls, beams, doors only) | Mini supermarket, bought, no equipment | Full-building cut-away | No | **JoJo** | — |
| `buildings/spaza/level-3/mini market/bring_back_the_shelves_and_a9c79d4e.png` | 2720×1530 | 2399×1327 | Mini market cut-away; empty aisle shelving and three glass fridges | Mini supermarket, equipped, no stock | Full-building cut-away | No | **JoJo** | — |
| `buildings/spaza/level-3/mini market/generate_an_interior_of_this_df999858.png` | 2720×1530 | 2399×1327 | Mini market cut-away; stocked aisles, bakery, meat counter, "Pay here" till, fridges, produce | Mini supermarket, equipped and stocked | Full-building cut-away | No | **JoJo**, red bottle fridge, Heart | — |
| `buildings/spaza/level-4/Spaza Shop 4.png` | 2720×1530 | 1543×1233 | Upgraded convenience store, glass canopy, deli, ATM | Between spaza and supermarket | Exterior | No (blocked) | **Coca-Cola** banners, Heart | — |
| `buildings/spaza/level-4/super market/01. Spaza Supermarket.png` | 2720×1530 | 2419×1302 | "Spaza Supermarket" exterior: large solar roof, glass front, seating, trolleys | Larger supermarket | Exterior | No | **Coca-Cola** banners and fridge, Heart | `spaza_l1` |
| `buildings/spaza/level-4/super market/02. Spaza Supermarket Empty.png` | 2720×1530 | 2418×1283 | Supermarket cut-away; empty tiled shell with back rooms | Larger supermarket, bought, no equipment | Full-building cut-away | No | clean (tank checked at full size) | — |
| `buildings/spaza/level-4/super market/03. Spaza Supermarket Empty Shelves.png` | 2720×1530 | 2418×1283 | Cut-away; empty aisles; liquor, bakery, butchery, pharmacy/money-transfer counters; fridges | Larger supermarket, equipped, no stock | Full-building cut-away | No | **Coca-Cola** fridge, Heart | — |
| `buildings/spaza/level-4/super market/03. Spaza Supermarket Stocked up.png` | 2720×1530 | 2419×1283 | Same cut-away, fully stocked | Larger supermarket, stocked | Full-building cut-away | No | **Coca-Cola** fridge, Heart | — |
| `buildings/spaza/damaged/make_this_to_look_like_2fb06576.png` | 2048×2048 | 1894×1590 | Small spaza, damaged (broken roof, cracked walls) | Small spaza, damaged | Exterior state | No | clean | Older `damaged/archive/…d07421f3_2K.png` |

The "Spaza Shop 3" and "Spaza Shop 4" exteriors are a different line from the mini-market and supermarket sets. They are a bigger corner spaza with no matching cut-aways, and they are drawn at a different size.

### Barber

| File | Canvas | Content | What it shows | Stage | Use | Integrated | Brand | Replaces |
|---|---|---|---|---|---|---|---|---|
| `buildings/barber-shop/01. Barber Shop.png` | 2720×1530 | 1599×1363 | Brick barber shop, striped awning, pole, bench, bicycle | Exterior | Map building | **Yes** (`barber_shop`, under its old filename) | clean | — |
| `buildings/barber-shop/02. Barber Shop Interior Empty.png` | 2720×1530 | 1542×1319 | Cut-away; empty chequered floor, wall lights | Bought, no equipment | Full-building cut-away | No | clean | — |
| `buildings/barber-shop/03. Barber Shop Furnished.png` | 2720×1530 | 1599×1319 | Cut-away; 2 barber chairs and mirror stations, wash basin, waiting chair, till desk | Equipped (2 chairs) | Full-building cut-away | No | clean | — |

### Hair salon

| File | Canvas | Content | What it shows | Stage | Use | Integrated | Brand | Replaces |
|---|---|---|---|---|---|---|---|---|
| `buildings/salon/01. Salon.png` | 2720×1530 | 1786×1175 | "Khanya's Hair & Braid Salon" exterior with mural | Exterior | Map building | No | **DStv** | `salon/archive/Hair_salon_storefront.png` (identical framing, also DStv) |
| `buildings/salon/02. Salon Empty.png` | 2720×1530 | 1786×1289 | Cut-away; empty rooms | Bought, no equipment | Full-building cut-away | No | **DStv** | — |
| `buildings/salon/03. Salon Furnished.png` | 2720×1530 | 1786×1289 | Cut-away; styling stations, washing basin, dryer, product wall, reception | Equipped | Full-building cut-away | No | **DStv** | — |

### Kota, shisa nyama, car wash (nothing new)

| File | Canvas | Content | What it shows | Integrated | Brand |
|---|---|---|---|---|---|
| `buildings/kota-shop/Kota Shop.png` | 2720×1530 | 2278×1361 | "Mama's Kota House" exterior, serving hatch, benches | **Yes** (`kota_shop`) | clean |
| `buildings/shisha-nyama/Create_South_African_township_bu__7d34f671_2K.png` | 2048×2048 | 1949×1640 | Shisa nyama exterior: three braai drums, brick braai stand, benches, shade cloth | No | clean |
| `buildings/car-wash/Car Wash.png` | 2720×1530 | 2470×1404 | "Kasi Car Wash" yard: 2 covered bays, vacuums, container office | No | **JoJo** (already blocked) |

Each also has construction, damaged and night states from 16–17 December (2048×2048); those are recorded in `ASSET_CATALOG.md` and unchanged.

### Characters (nothing new)

The two sheets dated 19 December are the existing `anim.sitting` and `anim.business_actions` sheets (2752×1536), already logged in `ASSET_ISSUES.md` as irregular and needing hand slicing. Between them they show five workers: spaza cashier with a card machine, kota cook (spatula, grill, wrapping), barber (clippers and comb), car washer (pressure hose and sponge) and stylist (spray bottle and comb). There are 4 action frames each, plus sitting poses. These are the only staff work poses available.

### Not business art

The `new assets/` JPEGs (barber, salon, car wash, takeaway, township and journey illustrations, 2720×1530, opaque) are marketing and splash illustrations. The `png's/` and `ui assets/` folders hold copies of already-catalogued art and UI parts. None of them is a candidate for in-game buildings.

## 5. Proposed use

- **Clean and ready to integrate:** the spaza small-shop set (exterior, empty cut-away, stocked cut-away), the level 2 empty cut-away, the supermarket empty shell, all three barber images, and the new damaged spaza.
- **Spaza evolution as supplied:** small spaza (level 1 set) → improved spaza (level 2 set) → mini supermarket (mini-market folder) → larger supermarket (supermarket folder). Every stage has the states the design asks for (shell, equipped without stock, stocked), except levels 1 and 2, which have no separate "equipped but unstocked" picture. In the level 1 empty cut-away the shelf frames are already present.
- **Blocked by brand marks:** every stage after the small spaza has at least one blocked state, and the mini-market stage is blocked entirely.

### Integrated (stage 2)

The spaza level 1 set (exterior, empty cut-away, stocked cut-away) is now the level 1 premises scene: exported to `assets/world/scenes/spaza_small_*.png` by `tools/asset-audit/p7-scenes-export.py` and drawn on the tile grid (`docs/SPAZA_PREMISES.md`). Level 2 shows the same scene because its stocked picture is blocked. Levels 3–5 keep the procedural rooms until clean art arrives.

## 6. Missing art

Nothing in this list exists anywhere in the project folders.

**Clean re-renders of supplied art** (the same image with the mark removed or replaced, see `TRADEMARK_REPLACEMENTS.md` for the replacement names):
1. Spaza level 2 stocked cut-away (`Spaza_Shop_2.png_42887c6e.png`): IWISA bag and Heart freezer.
2. Spaza level 2 exterior: Heart freezer.
3. Mini market, all four images: JoJo tank; also the red fridge with the bottle and the Heart freezer on the exterior and stocked views.
4. Supermarket exterior, empty-shelves and stocked views: Coca-Cola banners and fridge, Heart freezer.
5. Salon exterior, empty and furnished: DStv dish.
6. Car wash: JoJo tanks.

**Never supplied:**
- Kota: empty and equipped cut-aways (fryers, grill, prep counter, fridge).
- Shisa nyama: empty and equipped views (grills, prep, seating).
- Car wash: empty yard and per-bay states.
- A barber interior with more than two chairs, and a salon interior with more stations. The furnished pictures are fixed, so extra chairs, stations or bays can't be shown as they're added.
- Separate equipment items for the new businesses (chairs, basins, dryers, fryers, grills, vacuums), needed if equipment is drawn piece by piece.
- Staff and customer poses: a customer seated in the barber chair or under the dryer, customers queueing at a window, browsing with a basket, eating at a table, and vehicles (the existing vehicle sheet is blocked).
