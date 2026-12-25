# Monetise iKasi — Asset Catalog

**Status:** audit only. Nothing here is connected to the game. Original files are untouched.
**Source of truth for machine use:** `monetise-ikasi-artwork/asset-manifest.json` (rebuild with `python3 tools/asset-audit/build-asset-manifest.py`).
**Related:** `ASSET_MAPPING.md` (where each asset goes), `ASSET_ISSUES.md` (what is wrong / blocked).

---

## 1. Where the artwork actually is

The brief said the art was placed under `assets/`. It is **not**. `assets/` still contains only upstream files (`assets/team/*.webp` and four `.mp3`). The 20 generated images are in `monetise-ikasi-artwork/` (the folder structure created earlier), which is untracked in git. This audit covers that folder. `assets/team/*.webp` (upstream hire portraits) was not part of the audit.

## 2. Summary

| Metric | Value |
|--------|-------|
| Image files | 20 (16 PNG, 4 JPG) |
| Total size on disk | 140.1 MB |
| Decoded RGBA size, as-is | ~333 MB (see ASSET_ISSUES #5) |
| Exact duplicates (SHA-256) | **0** |
| Canvas size | 18 files are 2720×1530 (16:9); app icon is 2048×2048 |
| Real transparency | 16 PNGs yes; 4 JPGs are opaque |
| Single-image assets | 10 (logo, app icon, 8 buildings) |
| Sprite sheets | 8 (tiles, props, customers, employees, walk cycle, vehicles, products, UI icons) |
| Reference scenes | 2 (not game-ready) |

Every file was viewed visually; file names were not trusted. Where a name was misleading it is noted in section 4.

## 3. Inventory

"Trim" is the bounding box of pixels with alpha > 24 (ignores generation noise). "Empty" is the share of fully transparent pixels.

### 3.1 Branding

| File | Format | Size | Alpha | Trim (x,y,w,h) | What it is |
|------|--------|------|-------|----------------|------------|
| `branding/logo/Monetise_iKasi_logo.png` | PNG 6.4 MB | 2720×1530 | yes, 71% empty | 724,142,1271,1270 | Round badge logo: spaza, coins, growth arrow, "MONETISE iKasi — TOWNSHIP TYCOON" ribbon. Square content on a wide canvas. |
| `branding/app-icon/Monetise_iKasi_mobile_game_icon.jpg` | JPEG 2.1 MB | 2048×2048 | **no** | — | Rounded-square icon with spaza, shopkeeper, coins, title banner, on a white margin. |

### 3.2 Buildings (world)

All are single isometric (2:1) objects on a baked ground slab, one facing only (front faces south-west, side faces south-east), transparent background.

| File | Size | Trim (x,y,w,h) | Lowest ground point | What it is |
|------|------|----------------|---------------------|------------|
| `buildings/spaza/level-1/Spaza Shop 1.png` | 2720×1530, 6.4 MB | 645,159,1445,1225 | 1355,1383 | Basic yellow/blue spaza, corrugated roof, burglar gate, serving window |
| `buildings/spaza/level-2/Spaza Shop 2.png` | 7.0 MB | 645,159,1463,1225 | 1355,1383 | Awning, barred stoep, satellite dish, solar panel, gas cylinders, ice-cream freezer |
| `buildings/spaza/level-3/Spaza Shop 3.png` | 6.8 MB | 645,159,1493,1225 | 1355,1383 | "Convenience store": glass door, six solar panels, aircon, ATM, produce, fridge |
| `buildings/spaza/level-4/Spaza Shop 4.png` | 7.1 MB | 628,144,1542,1233 | 1348,1376 | Flat-roof store, deli/bakery sign, canopy, ATM, plants, bollards, bins |
| `buildings/kota-shop/Kota Shop.png` | 7.7 MB | 442,165,1876,1223 | 1335,1387 | "Mama's Kota House": painted container shack, tyres on roof, sink, gas bottles, bench |
| `buildings/barber-shop/Barber Shop.png` | 7.3 MB | 594,82,1599,1363 | 1403,1444 | Brick corner shop, striped awning, barber pole, bench, bicycle, rooftop aircon |
| `buildings/car-wash/Car Wash.png` | 10.8 MB | 124,85,2470,1403 | 1370,1487 | Whole **lot**: shipping-container office, tyre-fenced yard, JoJo-style tanks, vacuums, shade nets, lounge |
| `buildings/salon/Hair_salon_storefront.png` | 7.4 MB | 467,250,1786,1174 | 1400,1423 | "Khanya's Hair & Braid Salon": painted mural wall, plastic chairs, DStv dish |

Good news: Spaza levels 1–3 share the same left edge, top, bottom and ground point (±0 px). Level 4 is 7 px off. They can stack on one anchor.

### 3.3 Environment (world)

| File | Size | What it is |
|------|------|------------|
| `environment/pavements/Game_environment_tileset_design.png` | 2720×1530, 8.6 MB, 35% empty | **Road tileset**, not pavements: 28 tiles of ~310×310 px laid out 7×4. Straight roads (some cracked), 4 corner pieces, T-junctions, 4-way cross, pavement strip, dirt crossings, gravel/dirt fill, parking bays, zebra crossings. Tiles are fully opaque, **top-down square**. Grid spacing is irregular (x gaps 371–405 px). |
| `environment/props/Game_props_for_business_tycoon_4dea4a96.png` | 2720×1530, 11.5 MB, 61% empty | Prop sheet, ~58 distinct items: power poles (3), street lights (2), braais (2), water tanks (2), acacia (2) and jacaranda (2) trees, produce stand, umbrella stall, crate stack, cooler boxes, wheelie bins (3), drums (2), bin, benches (~6), fences/gates (3), wall panel, potted plants (4), tyre planters (4), street signs (4), A-frame signs (3), gas bottles, tyres, road barriers (2), pallet. Many touch or overlap, so only 45 regions auto-detect. |
| `environment/township/Mobile_business_tycoon_game_art_023489ad.jpg` | JPEG 3.6 MB, opaque | **Concept scene**, not assets: a full township block with spaza, "Fresh Cuts" container barber, "Shisha Nyama" grill, repairs kiosk, kasi car wash, vans, bakkies, scooter couriers. Isometric. |
| `environment/roads/Township_environment_for_mobile_…_7f1ba31c.jpg` | JPEG 3.7 MB, opaque | **Concept scene**: residential streets, houses, jacarandas, taxi rank with 9 minibuses, junctions, spaza stalls. Not a road asset despite the folder. Filename contains a Unicode `…`. |

### 3.4 Characters (world)

| File | Contents |
|------|----------|
| `characters/customers/A_character_sprite_collection.png` | 9 people standing, one static pose each: school learner, businesswoman, mother with shopping bag, child, man in bucket hat, young man in cap with tablet, construction worker (hard hat, hi-vis), elderly gogo with cane, teen with shopping bags. 8 regions: mother and child touch. Region heights 727–815 px. Baked ellipse ground shadow. |
| `characters/employees/Business_employee_character_sprite.png` | 5 staff, static: shop attendant woman (green apron), kota cook (striped apron), barber (clippers), car-wash attendant (pressure washer, hose), hair stylist (scissors, comb). Heights 1036–1059 px. |
| `characters/animations/Walking_animation_sprite.png` | **One** character (green/yellow letterman jacket, patterned bucket hat), 4 directions × 4 frames on a 680×383 cell grid: row 1 faces camera, row 2 faces away, row 3 faces left, row 4 faces right. Frame heights 339–346 px. Feet sit at cell y≈366 in all frames (consistent pivot). |

### 3.5 Vehicles (world)

`vehicles/Township_vehicle_sprite.png` — 4 vehicles, each one facing (towards south-east): white minibus taxi (654×573), teal delivery truck (609×563), courier motorbike with rider and orange box (341×408), red hatchback (592×430). Baked purple ground shadows.

### 3.6 Products and UI (interface)

| File | Contents |
|------|----------|
| `products/Spaza_shop_product_icon_collection.png` | 15 stock icons, fictional brands: Jozi Fizz cola, water, Daily Bread, milk, eggs, Lekka Chips, sweeties, Mzansi Gold choc, Golden Oil, Amandla Sugar, Super Rice, Spaza Wash, Softy toilet paper, Chakalaka beans, Marie biscuits. Transparent, 271–442 px per icon. |
| `ui/icons/Mobile_game_UI_asset_collection_20322ee9.jpg` | 15 HUD icons on a regular 5×3 grid of 414×414 cream rounded tiles: cash, gold bars, rank badge, shopfront, market stall, inventory chest, construction site, staff member, upgrade tools, task clipboard, trophy, gears, notification bell, happy shopper, delivery truck. **Opaque JPG.** |

### 3.7 Folders with no artwork

`ui/panels/` and `ui/backgrounds/` are empty. No panel frames, buttons, HUD bars, fonts, effects or audio were supplied. (The other folders are populated, though some files are misfiled — see section 4.)

## 4. Classification by purpose (not by folder)

| Purpose | Assets |
|---------|--------|
| **World sprites** | 8 buildings, props sheet, customer / employee / walk sheets, vehicles sheet |
| **World ground** | road tileset (`pavements/`) |
| **Interface** | UI icon sheet, product icon sheet |
| **Branding** | logo, app icon |
| **Reference only** | two township scenes (could become menu/loading backgrounds after review; they were asked to live in `environment/`) |

Misfiled by name or folder: the road tileset sits in `pavements/`; the "roads" JPG is a residential scene; the "township" JPG is a business scene. Originals were not moved.

## 5. Sprite sheet vs individual sprite

| Sheet | Cell layout | Slicing confidence |
|-------|-------------|--------------------|
| Tileset | 28 tiles, ~310 px, irregular spacing | High (regions detected, all 28) |
| Walk cycle | 4×4 fixed 680×383 cells, pivot at (340,366) | High |
| Employees | 5 sprites in a row | High |
| Customers | 8 regions for 9 people, rects overlap | Medium, extract by alpha mask |
| Vehicles | 4 sprites in a row | High |
| Products | 15 icons, 5×3, irregular | High |
| UI icons | 15 tiles, 414 px, regular grid | High |
| Props | 45 regions for ~58 items, many merged | **Low — manual slicing required** |

Individual files (no slicing needed): logo, app icon, all 8 buildings.

## 6. Relative scale (as generated — they do not agree)

| Subject | Height in source px |
|---------|--------------------|
| Employee (adult) | ~1045 |
| Customer (adult) | ~790 |
| Walk-cycle character (adult) | ~342 |
| Spaza door (estimate from L1) | ~400 |
| Minibus taxi | 573 tall, 654 wide |

An adult is therefore 2–3× the height of a spaza door on the character sheets and a minibus is shorter than the customers. Each sheet was generated at its own scale; see ASSET_ISSUES #3.

---

# Batch 2 — `png's/` import (86 images)

A flat folder `png's/` (project root, 86 PNGs, 2048×2048 or 2752×1536, all RGBA, no duplicates) was classified by viewing every image and **copied** (not moved; SHA-256 verified) into the matching folders of `monetise-ikasi-artwork/`. `png's/` itself is untouched. The copies are APFS clones (copy-on-write), so they take no extra disk space while the originals exist; the disk was nearly full when this was imported. File names were kept; the hash-suffixed names are unreadable, so labels live in `monetise-ikasi-artwork/asset-manifest-batch2.json` (rebuild with `python3 tools/asset-audit/import-batch2.py`). Status: audit only, nothing exported to `assets/`.

| Group | Count | Where it was put |
|-------|-------|------------------|
| Building states: night | 8 | `buildings/<business>/night/` |
| Building states: damaged | 8 | `buildings/<business>/damaged/` |
| Building states: under construction | 8 | `buildings/<business>/construction/` |
| New business buildings (day) | 3 | `buildings/shisha-nyama/`, `repairs-kiosk/`, `barber-shop/fresh-cuts-container/` |
| Houses | 8 | `buildings/houses/` |
| Taxi rank | 1 | `buildings/taxi-rank/` |
| Spaza variant (unclear state) | 1 | `buildings/spaza/variants/` |
| Customer sprites (static) | 7 | `characters/customers/` |
| Employee sprite (static) | 1 | `characters/employees/` |
| Walk/idle/work/sit sheets | 16 | `characters/animations/{customers,employees}/`, `animations/` |
| Spaza-interior props | 11 | `environment/props/spaza-interior/` |
| Load-shedding props | 4 | `environment/props/load-shedding/` |
| HUD icons | 5 | `ui/icons/` |
| Emotes | 4 | `ui/emotes/` (new) |
| Full-frame overlay | 1 | `ui/overlays/` (new) |

## Buildings by business

| Business | Day | Night | Damaged | Construction |
|----------|-----|-------|---------|--------------|
| Spaza | L1–L4 (batch 1) | 1 (L1 shape) | 1 (L1 shape) | 1 (probable) |
| Kota shop | batch 1 | yes | yes | yes |
| Barber (brick) | batch 1 | yes | yes | yes (probable) |
| Fresh Cuts container barber (**new design**) | yes | yes | yes | yes |
| Car wash | batch 1 | yes | yes | yes |
| Salon | batch 1 | yes | yes | yes |
| Shisha Nyama (**new**) | yes | yes | yes | yes |
| Repairs kiosk (**new**) | yes | yes | yes | yes |
| Houses | 8 designs, one state each | — | — | — |
| Taxi rank | 1 | — | — | — |

Spaza levels 2–4 have no night/damaged/construction states. "Probable" = matched by shape, no sign; confirm with the artist.

## Spaza-interior props (11)
Bread rack, chest freezer, shopping baskets, upright drinks fridge (COLD DRINKS / SPAZA), hanging snack rack, weighing scale, product display rack, soda crates, storage boxes, wall shelves, water-bottle rack. Not included: counter and till.

## Load-shedding props (4)
Backup generator, candle, LED lamp, dimmed streetlight.

## Characters
- 7 customers (delivery collector, driver, man in bucket hat, woman with shopping, student, construction worker, young professional) plus 1 kota cook. Single static pose, full figure, 1820–1925 px tall.
- 16 animation sheets (2752×1536). Layouts differ:

| Layout | Sheets |
|--------|--------|
| 12 columns × 4 rows (48 frames) | customer walk A, D, E, F, J |
| 10 columns × 4 rows (40 frames) | barber walk, customer walk B, G, I |
| Irregular, merged or fewer frames | customer walk C, H; employee walk; stylist walk; idle; sitting; business actions |

Frame height of the regular walk sheets is 330–390 px, close to the batch-1 walker (342).

## UI
- Icons: build-in-progress stall, loan application, transport works (minibus + crane), power outage, power warning.
- Emotes: empty thought bubble, shocked, happy, frustrated.
- Overlay: twilight vignette (almost no transparent pixels).

## Third-party marks (batch 2)
None found at inspection size in the props, characters, emotes, icons or houses. The two minibuses in the taxi rank and the transport icon are small; their grille/badge was not verifiable and needs a full-resolution check. Shop signs read "MONETISE iKasi", "SPAZA", "FRESH CUTS", "KASI BEAUTY", "KASI CAR WASH", "MAMA'S KOTA HOUSE", "SHISA NYAMA", "REPAIRS" — all in-house names.

---

# Batch 3 — `more images/` import (34 images: UI, panels, buttons, icons, app icons)

A second root-level folder, `more images/`, holds 34 files (10 PNG sheets with transparency, 24 opaque JPGs). All were viewed and **cloned** (APFS copy-on-write, SHA-256 verified) into `monetise-ikasi-artwork/`; the source folder is untouched. Labels: `monetise-ikasi-artwork/asset-manifest-batch3.json` (rebuild with `python3 tools/asset-audit/import-batch3.py`). Audit only: nothing exported or connected. No exact duplicates.

| Folder | File (short) | Format | What it is |
|--------|--------------|--------|------------|
| `ui/hud/` | `Create_2D_UI_game_assets_76071c0e.png` | PNG 2720×1530 | 12 HUD stat bars (coins, gems, level, XP, date, time, sales, growth, customers, notification, reputation, gift). Value wells are baked black |
| `ui/hud/` | `Create_UI_progress_bar_assets_bc11274a.png` | PNG | 16 progress bars: 8 with icons (star, shop upgrade, stock, happiness, medal, target, build, timer) + 8 plain fills in 7 colours |
| `ui/panels/` | `Create_2D_game_popup_frames_56bc97c8.png` | PNG | 6 popup frames (info, small, warning, success, shop, reward), 4 toast bars, 4 tooltip/speech shapes |
| `ui/panels/` | `Create_mobile_game_UI_assets_26f103e4.png` | PNG | 28 panel parts: plain panels, tabbed, awning shop frames, house frame, header ribbons/tabs, corner ornaments, stars |
| `ui/buttons/` | `Create_a_complete_illustrated_2D_10664441.png` | PNG | 30 buttons = 10 types × 3 states (normal / pressed / disabled): orange, green, blue, gold, red, cream, small square, round, cyan wide, small orange |
| `ui/buttons/` | `Create_mobile_game_interface_icons_13b0da4c.png` | PNG | 14 square control buttons: close, back, forward, plus, minus, tick, lock, unlock, expand, collapse, info, alert, help, bell |
| `ui/icons/` | `Create_game_navigation_icons_col…_5ea2b124.png` | PNG | 8 navigation buttons: business, tools/inventory, build, tasks, staff, property, shop, settings |
| `ui/icons/rewards/` | `Creating_illustrated_game_reward…_465f46f2.png` | PNG | 8 reward items: springbok coin, coin stack, cash, XP star, trophy, medal, chest, gift |
| `ui/icons/tiles/` | 21 single JPGs (2048²) | **opaque JPG** | Room, bank, community event, construction, daily challenge, festival, furniture, decoration (×2), repairs, living room, build, loan repayment, loan approved, loan overdue, entertainment venue, interest, promotion, retail build, upgrade build, utilities. Flat cream background |
| `ui/achievements/` | `Create_illustrated_business_achi…_7e0b733a_2K.jpg` | **opaque JPG** 2752×1536 | 8 shield badges (bronze, silver, gold, platinum, growth, premium, popularity, profit) on dark grey |
| `branding/app-icon/` | 3 JPGs (2048²) | opaque JPG | Three app-icon options, full-bleed square (art reaches the corners) |
| `branding/style-guide/` | `Create_a_premium_2D_illustrated_865c970c.jpg` | opaque JPG | UI style guide / mock-up (logo, palette, HUD, dialogs, buttons, toasts). **Reference only** |

Palette stated in the style guide: cream `#FDF8F0`, charcoal `#2A2724`, orange `#FF6B00`, green `#10B981`, blue `#0EA5E9`, yellow `#F59E0B`.

Third-party marks: none seen. The springbok coin copies the look of a real SA coin; low risk.

## Batch 3 — auto-sliced UI pieces (`ui/_sliced/`)

The sheets were cut automatically by `tools/asset-audit/slice-ui-sheets.py` (alpha-channel connected components, 8 px margin, full resolution, transparent PNG). Originals are untouched. Every cut was checked on an overlay. A list with sheet coordinates is in `monetise-ikasi-artwork/ui/_sliced/slice-manifest.json`. Total: **131 pieces**.

| Folder (`ui/_sliced/…`) | Pieces | Names |
|---|---|---|
| `buttons/` | 30 | `<type>_<normal\|pressed\|disabled>`; types: orange, green, blue, gold, red, cream, teal_square, purple_round, cyan_wide, orange_small |
| `controls/` | 14 | close, back, forward, plus, minus, tick, lock, unlock, expand, collapse, info, alert, help, bell |
| `nav/` | 8 | business, tools, build, tasks, staff, property, shop, settings |
| `rewards/` | 8 | springbok_coin, coin_stack, cash, xp_star, trophy, medal, chest, gift |
| `hud_bars/` | 12 | coins, gems, level, xp, date, time, sales, growth, customers, notification, reputation, gift |
| `progress_bars/` | 16 | 8 × `frame_*` (xp_star, shop_upgrade, stock, happiness, medal, target, build, timer) + 8 × `fill_*` colours |
| `popups/` | 14 | 6 × `popup_*` (info_large, small, warning, success, shop, reward), 4 × `toast_*`, 4 × `tooltip_*` |
| `panels/` | 29 | 8 × `panel_*`/`frame_*` (incl. awning, house, profile), `bar_flag`, 8 × `header_*`, 2 stars, 10 × `ornament_NN` corner pieces |

The panel sheet holds 29 pieces, not the 28 first counted.

Notes:
- Panels, popups and toasts have their header ribbon or tab painted into the frame. They are whole frames, not 9-slice kits.
- HUD bars carry a black value well and no text. Progress frames have transparent wells, so a fill can sit behind them.
- Buttons have no labels. The text is drawn by the game.
- Pieces keep their original large size (about 500–1100 px wide). Scaling happens at export.

Note: the HUD and panel sheets had small index numerals (1–12) printed beside items. `slice-ui-sheets.py` removes them before slicing, so the pieces are clean.
