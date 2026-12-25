# Monetise iKasi — Asset Issues

Found during the artwork audit (see `ASSET_CATALOG.md`). Nothing has been fixed or altered: originals are preserved and no replacement art was created. Severity: **B** = blocks connecting that asset, **M** = must be decided/fixed before shipping, **m** = minor.

<!-- PHASE2 START -->
> **Phase 2 update (17 Dec 2026).** Several items below have since been corrected or re-scoped; see `ASSET_CORRECTION_REPORT.md`. Resolved: transparency of the achievement badges; `customer_walk_g` / `customer_walk_i` are employees (`CHARACTER_MANIFEST.md`); per-state building scale and anchors (`BUILDING_VARIANTS.md`); spaza dark variant identified as an alternative design; PWA icons rebuilt (`PWA_ICON_REPORT.md`); trademark register with exclusions and fictional replacement references (`TRADEMARK_REPLACEMENTS.md`). Newly found: JoJo tanks on the car wash (all four images), five houses and the spaza dark variant; DStv dishes on three houses; a Coca-Cola crate in the best launcher-icon master; Toyota-style emblem on the taxi-rank minibuses.
<!-- PHASE2 END -->

<!-- AUDIT-2026-12-17 START -->
## Complete library audit — 17 Dec 2026

Full scan of **674 image files** (554 unique) in the repository. Details: `COMPLETE_ASSET_INVENTORY.md` (every file), `ASSET_CATEGORIES.md` (per category). Counts elsewhere in this document pre-date later batches and are superseded by this section. Nothing was altered by the audit.

### A. Result at a glance

| Group | Files | Meaning |
|---|---|---|
| Master artwork | 140 | Originals in `monetise-ikasi-artwork/` (+ 120 import duplicates) |
|   Ready | 36 | Already exported or sliced; runtime copies exist |
|   Ready after export | 81 | Good, transparent, needs only trim/scale/atlas (plus per-asset scale for buildings) |
|   Needs correction | 14 | Manual slicing, matting, scale decision or owner decision first |
|   Blocked (trademarks) | 6 | Held back; replacements requested |
|   Reference only | 3 | Mood scenes / style guide |
| Auto-sliced UI pieces | 131 | Derived from 8 sheets |
| Runtime copies | 229 | In `assets/`; none referenced by game code yet |
| Owner Photoshop cuts | 26 | `ui assets/` (HUD 12, popups 14); equivalent to auto-slices |
| Upstream | 28 | Business Tycoon originals; untouched |

### B. Assets requiring correction

**Needs correction (14 masters)**

| File | Id | Problem |
|---|---|---|
| `branding/app-icon/Monetise_iKasi_mobile_game_icon.jpg` | branding.app_icon | Opaque JPG with white margin and baked rounded-square; cannot be used directly as a maskable PWA/Android icon. |
| `buildings/spaza/variants/Spaza_shop_game_asset_aba0ccd4_2K.png` | building.spaza.dark_variant | unclear level/state; owner decision |
| `characters/animations/Create_sitting_sprite_sheet_b67233e1_2K.png` | anim.sitting | irregular layout / merged frames; manual slicing needed |
| `characters/animations/Walking_animation_sprite.png` | char.walk_a | ONE character (green/yellow jacket, bucket hat), 4 directions x 4 frames on a 680x383 cell grid. Not the same character as any on the customer/employee sheets and ~2.2x smaller. 4-dir only (engine paths are 8-dir). |
| `characters/animations/customers/Character_walking_animation_spri__8595d254_2K.png` | anim.customer_walk_c | irregular layout / merged frames; manual slicing needed |
| `characters/animations/customers/Create_walking_animation_sprite___4a7b5fb8_2K.png` | anim.customer_walk_h | irregular layout / merged frames; manual slicing needed |
| `characters/animations/employees/Create_employee_walking_animatio__f8b16ff9_2K.png` | anim.employee_walk | irregular layout / merged frames; manual slicing needed |
| `characters/animations/employees/Create_idle_animation_sprite_sheet_682a9853_2K.png` | anim.employees_idle | irregular layout / merged frames; manual slicing needed |
| `characters/animations/employees/Creating_business_animation_spri__203756fa_2K.png` | anim.business_actions | irregular layout / merged frames; manual slicing needed |
| `characters/animations/employees/Stylist_walking_animation_sprite__c2e43c17_2K.png` | anim.stylist_walk | irregular layout / merged frames; manual slicing needed |
| `characters/customers/A_character_sprite_collection.png` | char.customers | Single static pose each, front 3/4. 9 people, 8 regions (mother+child merged). Rect bounds overlap -> extract by alpha mask. |
| `characters/employees/Business_employee_character_sprite.png` | char.employees | 5 employees, static front pose. ~40% taller than customers on their sheet. |
| `environment/props/Game_props_for_business_tycoon_4dea4a96.png` | env.props | ~58 visually distinct props; 45 auto-detected regions because many touch/overlap. Needs manual slicing. |
| `ui/achievements/Create_illustrated_business_achi…_7e0b733a_2K.jpg` | ui.achievements.badges | opaque JPG on dark grey; needs matting |

**Blocked by third-party trademarks (6)**: `Car Wash.png` (JoJo-branded water tanks); `Hair_salon_storefront.png` (DStv dish logo); `Spaza Shop 2.png` (ice-cream freezer carries a Wall's/Heart-style logo); `Spaza Shop 3.png` (Coca-Cola fridge, ice-cream freezer logo); `Spaza Shop 4.png` (two Coca-Cola signs, Coca-Cola fridge, ice-cream freezer logo); `Township_vehicle_sprite.png` (visible Toyota, Hyundai and Volkswagen badges)


**No genuine transparency (30 masters)** — opaque JPG or flat background: Additional icons 22, App icon and splash screen 4, Township environment 2, Reference sheets 1, HUD elements 1. Fixed so far: 21 single icons and the HUD icon sheet (matted, exported). Still opaque: 4 app icons (fine as launcher masters), achievement badges (8, dark background), style guide and 2 township scenes (reference).


### C. Character animation consistency

Rows of every walk sheet are screen directions: front, back and two side rows (left/right, not verified per sheet). There are **no isometric diagonal** frames, but the engine paths are 8-directional. Front and back rows show little leg motion; the side rows carry the real stride. Each sheet is a different character; none matches the batch-1 sprite sheets.

| Id | Character | Type | Sheet | Layout | Detected | Action |
|---|---|---|---|---|---|---|
| anim.barber_walk | Barber (black T-shirt, apron) | employee | 2752×1536 | 10×4 | 40 frames, 301–396 px tall | Slice by grid |
| anim.customer_walk_a | Man, straw hat, rainbow jacket, shopping bag | customer | 2752×1536 | 12×4 | 48 frames, 330–343 px tall | Slice by grid |
| anim.customer_walk_b | Elderly woman with stick and baskets | customer | 2752×1536 | 10×4 | 40 frames, 339–347 px tall | Slice by grid |
| anim.customer_walk_c | Mother holding a child’s hand (two figures) | customer | 2752×1536 | irregular | 32 frames, 242–372 px tall | Manual slicing |
| anim.customer_walk_d | School learner, navy uniform, backpack | customer | 2752×1536 | 12×4 | 48 frames, 326–343 px tall | Slice by grid |
| anim.customer_walk_e | Courier in blue jacket carrying a parcel | customer | 2752×1536 | 12×4 | 48 frames, 340–344 px tall | Slice by grid |
| anim.customer_walk_f | Man, khaki safari hat, satchel | customer | 2752×1536 | 12×4 | 48 frames, 339–367 px tall | Slice by grid |
| anim.customer_walk_g | Shop assistant (yellow apron) — **an employee, id says customer** | employee | 2752×1536 | 10×4 | 40 frames, 302–387 px tall | Slice by grid |
| anim.customer_walk_h | Businesswoman, navy suit, brown handbag | customer | 2752×1536 | irregular / merged | 30 frames, 382–687 px tall | Manual slicing |
| anim.customer_walk_i | Car-wash attendant (navy overalls, yellow boots) — **an employee, id says customer** | employee | 2752×1536 | 10×4 | 40 frames, 337–383 px tall | Slice by grid |
| anim.customer_walk_j | Construction worker (hard hat, orange vest) | worker | 2752×1536 | 12×4 | 48 frames, 354–362 px tall | Slice by grid |
| anim.stylist_walk | Hair stylist (brown apron) | employee | 2752×1536 | 10×4, frames merged | 35 frames, 287–1004 px tall | Manual slicing |
| anim.employee_walk | Kota cook (white cap, apron) | employee | 2752×1536 | 3 directions × 8, irregular | 24 frames, 434–486 px tall | Manual slicing |
| anim.employees_idle | Idle poses: assistant, cook, barber, car-wash, stylist | employee | 2752×1536 | irregular | 13 frames, 686–722 px tall | Manual slicing |
| anim.sitting | Seated poses on stools, crates, chairs (5 roles) | employee | 2752×1536 | irregular | 23 frames, 406–959 px tall | Manual slicing |
| anim.business_actions | Work actions: serving, cooking, cutting, washing, styling | employee | 2752×1536 | irregular | 7 frames, 289–1516 px tall | Manual slicing |
| char.walk_a | Man, green/yellow jacket, bucket hat (batch 1) | customer | 2720×1530 | 4 dir × 4, 680×383 cells | 16 frames, ~340 px tall | Manual slicing |

**Id correction:** `anim.customer_walk_g` and `anim.customer_walk_i` depict employees (shop assistant, car-wash attendant). Ids are unchanged to keep the manifests stable; use the role column above.


**Coverage by role** (static pose / walk / idle / sit / work):

| Role | Static | Walk | Idle | Sit | Work |
|---|---|---|---|---|---|
| Shop assistant (yellow apron) | yes | yes (g) | yes | yes | yes |
| Kota cook | yes (+1 single) | 3 dir only | yes | yes | yes |
| Barber | yes | yes | yes | yes | yes |
| Car-wash attendant | yes | yes (i) | yes | yes | yes |
| Hair stylist | yes | yes (merged) | yes | yes | yes |
| Shisha nyama staff | **no** | **no** | **no** | **no** | **no** |
| Repairs technician | **no** | **no** | **no** | **no** | **no** |
| Taxi driver / marshal | **no** | **no** | **no** | **no** | **no** |
| Security guard | **no** | **no** | **no** | **no** | **no** |
| Construction worker | yes (customer sheet) | yes (j) | **no** | **no** | **no** |
| Courier | yes (single) | yes (e) | **no** | **no** | **no** |
| Customers (7 walkers, 9 sheet + 7 single poses) | yes | 7 characters | **no** | **no** | buying poses only |

**Missing cycles:** run/wave/carry/pay for any role; idle, sit and work for all customers and for the courier and construction worker; walk cycles for the 7 business-specific customer poses (the walkers appear to be different people from the buying-pose singles; not confirmed); 8-direction (diagonal) frames for every walk; no sheet has a consistent frame count (10 or 12 per direction).


**Character scale** (figure height in source pixels; each class was drawn at a different size, so each needs its own scale factor):

| Set | Figure height | Compared with walk sheets (~340 px) |
|---|---|---|
| Batch-1 walker `char.walk_a` | ≈340 px | 1.0× |
| Batch-2 walk sheets (12×4 / 10×4) | ≈290–390 px | ≈1.0× |
| Batch-1 customers sheet (static) | 727–815 px | ≈2.3× |
| Batch-1 employees sheet (static) | 1036–1059 px | ≈3.1× |
| Employee walk / idle sheets | 434–486 px / 686–722 px | 1.3× / 2.1× |
| Seated and action sheets | 400–1500 px (irregular) | varies |
| Batch-2 single customer/cook sprites | 1820–1925 px | ≈5.6× |

A character class needs one agreed on-screen height (for example 1 tile = 64 px wide, person ≈ 1.1 tiles tall); a per-sheet scale factor then normalises everything. Frame **counts** are inconsistent (10 vs 12 per direction) and need per-clip frame rates.


### D. Building state coverage

| Business | Day | Night | Damaged | Construction |
|---|---|---|---|---|
| Spaza shop | 4 (L1–L4) (L2–L4 blocked) | 1 | 1 | 1 |
| Kota shop | 1 | 1 | 1 | 1 |
| Barber shop (brick) | 1 | 1 | 1 | 1 |
| Fresh Cuts barber (container) | 1 | 1 | 1 | 1 |
| Car wash | 1 blocked | 1 | 1 | 1 |
| Hair salon | 1 blocked | 1 | 1 | 1 |
| Shisha nyama | 1 | 1 | 1 | 1 |
| Repairs kiosk | 1 | 1 | 1 | 1 |
| Taxi rank | 1 | **missing** | **missing** | **missing** |
| Houses (8 designs) | 8 | **missing** | **missing** | **missing** |

Not supplied at all: upgrade levels beyond L1 for every business except the (blocked) spaza L2–L4; night/damaged/construction for the taxi rank and houses; extra views for rotation; the dark spaza variant is unplaced.


**State scale vs the day building** (width of the drawn content, ratio to the day view). A state that is not ×1.00 would "jump" when swapped:

| Business | Day | Night | Damaged | Construction |
|---|---|---|---|---|
| Spaza shop | 1445 px | 1772 px (×1.23) | 1884 px (×1.30) | 1860 px (×1.29) |
| Kota shop | 1876 px | 1905 px (×1.02) | 1841 px (×0.98) | 1915 px (×1.02) |
| Barber shop (brick) | 1599 px | 2023 px (×1.27) | 2025 px (×1.27) | 1994 px (×1.25) |
| Fresh Cuts barber (container) | 1884 px | 1731 px (×0.92) | 1730 px (×0.92) | 1799 px (×0.95) |
| Car wash | 2470 px | 2031 px (×0.82) | 2008 px (×0.81) | 2008 px (×0.81) |
| Hair salon | 1786 px | 2022 px (×1.13) | 1994 px (×1.12) | 1940 px (×1.09) |
| Shisha nyama | 1949 px | 1949 px (×1.00) | 1950 px (×1.00) | 1951 px (×1.00) |
| Repairs kiosk | 1606 px | 1673 px (×1.04) | 1634 px (×1.02) | 1928 px (×1.20) |

Batch-2 images were each fitted to their 2048² canvas, so the same building differs by up to **±25%** between its day and state images.


### E. Transparency, dimensions and memory

| Check | Finding |
|---|---|
| Measured alpha | true alpha 571 · alpha channel but opaque 29 (28 ground tiles are intentionally opaque) · no alpha 74 |
| Master dimensions | 2048×2048 ×94, 2720×1530 ×28, 2752×1536 ×18 |
| Memory | 140 masters decode to 12–18 MB each as RGBA (2720×1530 = 16 MB, 2752×1536 = 16 MB). Never load masters in the game; only `assets/` copies |
| Faint alpha haze | Nav sheet 25 %, twilight overlay 11 %, HUD sheet 10 %, popups/panels ~2 % of pixels have alpha 1–24; trimmed away by thresholding |
| PWA icons | `manifest.json` declares `og-image.jpg` (**1200×630**, JPEG, not square) as both 192×192 and 512×512 icons; it is the upstream placeholder |
| Splash screen | none supplied; the logo (2720×1530 canvas, content ≈47%) is the only candidate |
| App icon | 4 options: 3 full-bleed 2048² (usable as masters), 1 with white margin and baked rounded square (unusable). No 192/512/maskable files yet |

### F. UI completeness

| Needed by the game | Supplied | Gap |
|---|---|---|
| Buttons (primary/secondary/danger, 3 states) | 10 types × 3 states + 14 control buttons | No labels (draw text in game); no toggle, checkbox, slider, input field, scrollbar, tab bar |
| Panels and dialogs | 9 frames, 8 headers, 6 popups, 4 toasts, 4 tooltips, 10 corner ornaments | Borders are painted-in (not 9-slice kits); no list-row/card, no modal backdrop, no divider |
| HUD | 12 stat bars, 8 bottom-nav buttons | Value wells are baked black (text on top); no minimap frame, no speed-control set, no clock face |
| Progress | 8 frames + 8 fills | Complete for horizontal bars; no radial/timer ring |
| Icons | 15 HUD + 21 single + 8 rewards + 8 nav + 5 status | Overlapping sets in 3 styles; no currency "R" glyph icon; achievements not matted |
| Notifications | 4 emotes, 4 toasts | Emote set lacks anger/love/tired/waiting |
| Typography | none | No fonts supplied |
| Effects | twilight overlay only | No money-pop, dust, smoke, steam, sparkle, confetti, rain, damage smoke |
| Branding | logo + 4 icon options | No splash, no loading screen, no adaptive-icon layers, no store graphics |

### G. Still missing (consolidated)

| Area | Missing |
|---|---|
| Trademark-free replacements | Spaza L2–L4 (Coca-Cola, ice-cream freezer logo), car wash (JoJo tanks), salon (DStv), vehicles (Toyota, Hyundai, VW) |
| Spaza interior props | Counter/serving hatch with burglar bars, till/cash register, airtime/data stand, phone-charging station, price board, security gate, unbranded ice-cream freezer, shelving for non-food. 11 props exist (fridge, chest freezer, wall shelves, product rack, hanging snack rack, bread rack, water rack, soda crates, storage boxes, scale, baskets) |
| Business-specific props | Nothing for kota, barber (chair, mirror), car wash (hose, bay), salon (basin, dryer), shisha nyama (braai, grill), repairs (bench, tools) |
| Products | Only the 15 spaza stock icons; none for kota menu items, hair services, car-wash services, braai/shisha, repair parts |
| Buildings | Upgrade levels (L2+) for non-spaza businesses; states for taxi rank and houses; extra views; isometric ground tiles; taxi-rank vehicles |
| Roads and environment | Isometric re-render of the 28 tiles; road markings, kerbs, crossings; trees, bins, signs, fences, washing lines; slicing of the ~58 props on the provisional sheet; a standalone daytime streetlight (only the dimmed load-shedding one is a separate file) |
| Characters | Staff for shisha nyama, repairs, taxi, security; all idle/sit/work for customers; diagonal walk frames; one consistent scale |
| Vehicles | Any unbranded vehicles (all 4 are blocked); delivery bike/van; per-direction views |
| Effects | Money pop, dust, smoke, steam, rain, level-up, construction dust |
| Branding | Splash/loading screen, adaptive icon layers, 192/512/maskable PNGs, store screenshots |
| Fonts and sound | No fonts; audio is upstream placeholder music only |

### H. Other findings

- **Duplicates:** 120 byte-identical import copies (`png's/` 86, `more images/` 34). The 26 Photoshop layers in `ui assets/` are new cuts of two sheets already sliced automatically.
- **Two barber designs** (brick Barber Shop and Fresh Cuts container) — decide whether both ship.
- **Text baked into art:** shop signs (KASI CAR WASH, KASI BEAUTY & HAIR SALON, MONETISE iKasi SHISA NYAMA, KASI KOTAS apron). Fixed language; not localisable.
- **Naming:** generated hash names; use manifest ids, never filenames, in code.
<!-- AUDIT-2026-12-17 END -->


| # | Sev | Issue | Affects |
|---|-----|-------|---------|
| 1 | m | Art not under `assets/` | all |
| 2 | **B** | Third-party trademarks in artwork | 7 files |
| 3 | **B** | Inconsistent scale between sheets | characters, vehicles, buildings |
| 4 | **B** | Ground tiles are top-down squares, engine is 2:1 isometric | tileset |
| 5 | M | File size and memory | all |
| 6 | M | Buildings have one facing only | 8 buildings |
| 7 | M | Opaque JPGs where transparency/alpha is needed | UI icons, app icon |
| 8 | M | Character animation coverage | characters |
| 9 | M | Props sheet cannot be sliced automatically | props |
| 10 | m | Files in the wrong folders; reference scenes mixed with assets | 3 files |
| 11 | m | Baked shadows, ground slabs and stray alpha noise | most PNGs |
| 12 | M | Missing artwork | see list |
| 13 | m | File naming | most |
| 14 | m | Text and prices baked into art | buildings, props |

---

## Resolution status

| # | Status |
|---|--------|
| 2 trademarks | Held back; brief and licence checklist in `ARTWORK_REQUESTS.md`; awaiting new art or licences |
| 4 ground tiles | Square tiles exported + affine-transform route validated on a preview; isometric re-render requested |
| 5 size | Runtime copies are trimmed, 50%, PNG (~7 MB for the exported set) |
| 6 rotation | Locked to one facing; extra views requested |
| 7 opaque JPG | HUD icons: transparent + tile sets exported (2 glow icons light-background only). App icon still open |
| others | Open |

---

## Batch 2 (`png's/`) — new findings

1. **Canvas-fitted scale.** Every new building fills its 2048×2048 canvas (about 1750–2050 px wide) regardless of real size, so scale differs from batch 1 and between assets: spaza night is 1772 px wide vs 1445 for spaza L1 (1.2×); brick barber night 2023 vs 1599 (1.27×); salon night 2022 vs 1786; car wash night 2031 vs 2470 (0.82×). A house is as wide as a shop. Per-asset scale factors are needed so each state matches its base building; one uniform factor will not work.
2. **State footprints differ from the base.** Ground patches vary (slab, dirt patch, pavement). Anchors of states do not line up with the day sprite automatically; needs per-asset anchor calibration (lowest-point anchor will be inaccurate on organic dirt edges).
3. **Spaza states cover L1 only.** Night/damaged/construction exist for one spaza shape; L2–L4 have none. Spaza levels 2–4 are still IP-blocked anyway (see #2).
4. **Two barbers.** The brick "Barber Shop" (batch 1) and the new "Fresh Cuts" container barber are different designs. Decide whether both are in the game.
5. **Animation sheets are inconsistent.** 5 sheets are 12×4, 4 are 10×4, 7 are irregular or have merged frames (idle, sitting, business actions, stylist and employee walk, customer walk C and H). Each sheet is a different character and none matches the batch-1 customers/employees. Frame pivots on the irregular ones need manual work. Walk sheets are screen-direction rows (4 dirs), not the 8 iso diagonals.
6. **Single sprites are very large and a different scale again.** New customer/employee figures are 1820–1925 px tall vs 790 (batch 1 customers), 1045 (employees), 342 (walkers). Needs per-class normalisation.
7. **`spaza/variants/`** Dark Monetise-iKasi-branded spaza shell: unclear whether it is a level, a night state or a starting state. Needs a decision.
8. **Twilight overlay** is a full-frame vignette PNG with almost no transparent pixels (about 1%); at 2048² it will be heavy if kept full size; better rebuilt as a tiny stretchable gradient — but that would be new art, so it is left as is.
9. **No logos found**, but small vehicles (taxi rank, transport icon) are unverified at full resolution.
10. **Coverage now:** the "missing" list in section 12 below is partly filled: spaza-interior props (no counter/till), building states, new businesses (shisha nyama, repairs kiosk, houses, taxi rank), emotes, load-shedding props, extra icons, idle/work/sit sheets. Still missing: panels, buttons, HUD frames, backgrounds, fonts, spaza L2–L4 states, unbranded replacements, isometric tiles, app-icon sizes, money/dust effects.

---

## Batch 3 (`more images/`) — new findings

1. **Panels, buttons and HUD bars were supplied as sheets; the 8 main sheets are now auto-sliced into `ui/_sliced/` (131 pieces).** Panels and popups still need 9-slice margins. Pieces have baked empty text wells and no labels, so game text must be drawn over them (DOM/canvas). Slicing and 9-slice margins still to be defined.
2. **21 single icons and the achievement badges are opaque JPGs.** The icons have a flat cream background (same matting approach as the batch-1 HUD icons is possible); the badges sit on dark grey with soft shadows and glows, harder to cut cleanly. Both need transparent versions before use over coloured UI.
3. **Overlapping icon sets.** Batch 1 has a 15-icon HUD sheet, batch 2 has 5 icons, batch 3 has 8 navigation + 21 single icons. Several concepts repeat (build, loan, construction, shop, staff, settings, bell). One consistent set needs choosing; icon styles differ (cream tile vs coloured rounded square vs bare object).
4. **Scale.** UI sheets are 2720×1530; elements are 100–870 px. They must be downscaled to touch-target sizes; not yet calibrated against the DOM UI.
5. **App icon.** All three options are full-bleed squares (no baked transparent corners), which fixes the earlier "baked rounded shape" problem. The title "MONETISE iKasi" sits close to the bottom edge, so an adaptive/maskable crop (safe zone ≈ central 66%) may cut it. Plain full-bleed option: `Design_mobile_game_app_icon_742e2193`. 192/512/maskable sizes still to be generated.
6. **Style guide shows intended UI**, including text and numbers. It is a mock-up, not an asset.
7. **Twilight overlay and emotes** from batch 2 sit in `ui/overlays` and `ui/emotes`.
8. **Still missing:** fonts, `ui/backgrounds` (empty; township scenes could be used if approved), unbranded replacements for the 7 blocked files, isometric tiles, spaza L2–L4 states, effects (money pop, dust).

---

## 1. Art is not under `assets/`
The brief says `assets/`; the files are in `monetise-ikasi-artwork/`. `assets/` has only upstream `team/*.webp` and four `.mp3`. Nothing is lost; this is just a location note. Runtime copies will go under `assets/{brand,world,ui}` only after approval.

## 2. Third-party trademarks (blocking)
Real brands are visible in the art. They are a legal risk for a commercial release and in app-store review, and they conflict with the project's MIT-compatible/licensed-assets rule (`ASSET_INTEGRATION_PLAN.md` §7).

| File | What was seen |
|------|---------------|
| `Spaza Shop 4.png` | Two **Coca-Cola** banners on the sign, Coca-Cola glass-door fridge with bottle |
| `Spaza Shop 3.png` | Coca-Cola fridge with bottle and script logo |
| `Spaza Shop 2.png`, `3`, `4` | Ice-cream freezer with a Wall's / Heart-brand-style heart logo and "ICE CREAM" |
| `Hair_salon_storefront.png` | **DStv** logo on the satellite dish |
| `Car Wash.png` | **JoJo** water tanks (name embossed). The tanks in the props sheet are unbranded and fine |
| `Township_vehicle_sprite.png` | **Toyota** badge on the minibus (Quantum/Hiace shape), **Hyundai** badge on the truck (H100 shape), **Volkswagen** badge on the red Golf (Citi Golf shape) |
| `Barber Shop.png`, `Kota Shop.png`, spaza L1, characters, products | No third-party marks found |

The two reference scenes were only viewed at overview size, not scanned at full resolution.

**Action needed from you:** decide whether to (a) have these re-generated with unbranded designs (recommended — I will not paint over or invent art myself), (b) clear licences, or (c) hold these assets back. The manifest marks them `blocked-ip`.

Not affected: product icons use fictional brands (Jozi Fizz, Lekka Chips, Mzansi Gold, …) — fine.

## 3. Inconsistent scale (blocking for characters/vehicles)
Each sheet was generated independently. Sizes in source pixels:

| Subject | Height |
|---------|--------|
| Employee adult | ~1045 |
| Customer adult | ~790 |
| Walk-cycle character | ~342 |
| Spaza L1 door (estimate) | ~400 |
| Minibus (tall) | 573 |
| Motorbike with rider | 408 |

So a customer is roughly twice the height of a shop door and taller than a minibus; employees are ~30–40% larger than customers. Scale must be normalised per sheet class, calibrated visually inside the engine. No sheet should be stretched; a single uniform factor per sheet is enough.

## 4. Road tiles are top-down squares (blocking for the tileset)
28 tiles of ~310×310 px drawn from directly above. The engine projects `TILE_W=64 : TILE_H=32` diamonds and the buildings and scenes are 2:1 isometric. Dropping square tiles into diamonds would require either:
- an **affine transform at draw time** (rotate 45°, squash vertically — masters untouched, some blur), or
- a re-render of the tiles in isometric by the artist (best quality).

Also: tile spacing in the sheet is irregular (x gaps 371–405 px), and seam continuity between neighbouring tiles was **not verified** (edge colour difference between adjacent straight tiles was ~3× the interior value, so visible seams are possible). Decision needed.

## 5. File size and memory
- 140 MB on disk; ~300 MB if every canvas were decoded as RGBA (333 MB including the reference scenes). A mid-range Android WebView will not hold that.
- 53–89% of every PNG canvas is empty transparent space.
- Estimated decoded memory: trimmed full-res ~160 MB; trimmed 50% ~40 MB; trimmed 25% ~10 MB. Runtime exports must be trimmed and downscaled, with masters kept.

## 6. Buildings have a single facing
Each building shows only its south-west and south-east faces. `rotation.js` supports four rotations. Options: lock façades to one orientation (simplest; allowed by the integration plan's "single façade sprite per room"), horizontally mirror (gives a second facing but **mirrors the signage text**), or commission extra views. Needs a decision; do not mirror text silently.

Also: the Car Wash is a whole lot (2470 px wide), about 1.7× wider than the spaza sprites, so it needs a bigger tile footprint than the other businesses.

## 7. Opaque JPGs where PNG/alpha is needed
- **UI icon sheet** is a JPG, fully opaque, with each icon on a baked cream rounded tile and JPEG compression artefacts. A transparent version is needed; I will not cut it out without approval because matting an illustrated edge risks halos. Alternatively the tile can be kept as an intentional button style.
- **App icon** is a JPG with a white margin and a baked rounded-square shape. Android adaptive/maskable icons and 192/512 PWA icons need a full-bleed square master.

## 8. Character coverage
- Customer and employee sheets are **static poses only**: no idle, walk, work or sit frames.
- The walk-cycle sheet animates **one** character who does not appear on the other sheets, at ~0.43× the customers' size. There is no walk cycle for any customer or employee.
- Walk directions are screen-space (down, up, left, right); the engine's `dir` is the four isometric diagonals (NE/SE/SW/NW per the plan). Mapping needs a decision (e.g. down→SE, right→NE, left→SW, up→NW) and diagonal poses may look off.
- 4 directions × 4 frames is fine for the plan's "minimum viable".
- Mother and child touch and cannot be separated cleanly. Customer bounding rects overlap each other; export by alpha mask, not rectangles.

## 9. Props sheet cannot be sliced automatically
~58 items, but only 45 alpha regions detect because many touch or overlap (both water tanks, both bins, the two trees in a column, benches, poles). All props regions in the manifest are `provisional`. Manual slicing (or per-prop files from the artist) is required before they get ids.

## 10. Misplaced files
- Road tileset is in `environment/pavements/`.
- `environment/roads/` holds a residential scene (no roads asset).
- `environment/township/` holds a business scene.
- Both scenes are concept art: they contain assets that do not exist separately (container barber "Fresh Cuts", "Shisha Nyama", repairs kiosk, houses, taxi rank).

## 11. Baked shadows, ground slabs and alpha noise
- Characters and vehicles carry a baked ground shadow; buildings carry a baked ground slab. Adjacent buildings will show overlapping slabs; the shadow darkens twice on overlap.
- 3–86 thousand pixels per PNG have alpha 1–24 (barely visible). They inflate naive bounding boxes (nearly every PNG reports a near full-canvas bbox at alpha > 0). The manifest trims at alpha > 24. Cleaning these should be an explicit export step.
- Edge halos on semi-transparent pixels were not measured.

## 12. Missing artwork (not invented)
- **Panels, buttons, HUD frames, backgrounds, fonts** (`ui/panels`, `ui/backgrounds` are empty).
- **Spaza interior**: counter, till, stock shelves, fridge as prop. The buildings are exteriors only; the props sheet has crates and coolers but none of these.
- **Walk/idle cycles** for customers and employees; extra directions/states for vehicles (single facing).
- **Other building states**: construction, damaged, night.
- **Second-business assets** from the reference scenes: Fresh Cuts container barber, Shisha Nyama, repairs kiosk, houses, taxi rank.
- **Effects**: money pop, dust, load-shedding overlay, emotes.
- **Icons**: only 15 HUD icons; none for rooms, events, loans, or build categories.
- **App icon/splash** in the sizes the stores require.

## 13. File naming
Spaces (`Spaza Shop 1.png`, `Car Wash.png`), mixed styles (`Hair_salon_storefront.png`, `A_character_sprite_collection.png`), generator hash suffixes (`…_4dea4a96`), and a Unicode ellipsis in `Township_environment_for_mobile_…_7f1ba31c.jpg`. Originals are left as is; the manifest provides canonical ids (`building.spaza.l1`). Runtime copies get clean names.

## 14. Text and prices baked into art
Sign text such as "SPAZA SHOP & CONVENIENCE STORE", "KOTA & CHIPS", "Special R25", "FULL KOTA R35" is part of the pixels. Prices in art will not follow game balance or localisation, and the Rand symbol is hard-coded. Treat as decoration; the game must not rely on them.

---

## What is fine
- No exact duplicates (SHA-256 across all 20 files).
- Transparent PNG on all sprite sheets.
- Spaza L1–L3 share an identical anchor and footprint; L4 is 7 px off — consistent enough to stack.
- Walk cycle has a constant foot pivot at cell (340,366).
- Style is coherent across buildings, characters, props and icons.
