# Changelog

All notable changes to **Monetise iKasi** are documented here.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning will follow [Semantic Versioning](https://semver.org/) once the first Monetise release is cut; until then entries are listed under *Unreleased*.

> This project is a fork of [TeamDay-AI/business-tycoon](https://github.com/TeamDay-AI/business-tycoon), licensed MIT, © 2026 TeamDay AI. Upstream history is preserved in git. The in-game upstream changelog page lives at `changelog/index.html` and is unrelated to this file.

## [Unreleased]

### Added
- `AGENTS.md` — architecture, coding standards, and development rules for agents and contributors.
- `CHANGELOG.md` — this file.
- `docs/PROJECT_AUDIT.md`, `docs/EXISTING_SYSTEMS.md`, `docs/REPLACEMENT_PLAN.md`, `docs/ASSET_INTEGRATION_PLAN.md`, `docs/TECHNICAL_ROADMAP.md` — approved repository audit and transformation plans.
- `docs/DEVELOPMENT_WORKFLOW.md` — branching, commit, verification, and release workflow.
- `docs/README.md` — documentation index.
- `development` branch for integration work.
- Local git tag `baseline-upstream-7da41dc` marking the untouched upstream code.
- `monetise-ikasi-artwork/` — source folder for the generated artwork (originals, unmodified) and `asset-manifest.json`, the central manifest (audit only; not connected to the game).
- `docs/ASSET_CATALOG.md`, `docs/ASSET_MAPPING.md`, `docs/ASSET_ISSUES.md`, `docs/ARTWORK_REQUESTS.md` (unbranded re-generation brief, licence checklist, isometric tile and extra-view requests) — artwork audit, proposed mapping and issues list.
- Runtime copies of approved, unblocked art: `assets/brand/logo.png`, `assets/world/buildings/{spaza_l1,kota_shop,barber_shop}.png`, `assets/world/ground/tile_*.png` (28, top-down), `assets/ui/items/*.png` (15), `assets/ui/icons/*.png` (15 transparent) and `assets/ui/icons_tile/*.png` (15 with tile), plus `assets/asset-manifest.json`. Not yet referenced by game code. Made by `tools/asset-audit/export-runtime.py`.
- `monetise-ikasi-artwork/` batch 2: 86 images from `png's/` copied (originals kept, checksums verified) into building-state, house, taxi-rank, props, animation, emote, icon and overlay folders; labels in `asset-manifest-batch2.json`. Made by `tools/asset-audit/import-batch2.py`. Audit only, not exported or connected.
- `monetise-ikasi-artwork/` batch 3: 34 images from `more images/` (HUD bars, progress bars, panels, popups, buttons, control icons, navigation icons, rewards, achievement badges, 21 single icons, 3 app-icon options, UI style guide) cloned into `ui/` and `branding/` folders; labels in `asset-manifest-batch3.json`. Made by `tools/asset-audit/import-batch3.py`. Audit only, not exported or connected.
- `monetise-ikasi-artwork/ui/_sliced/`: 131 individual UI pieces auto-cut from the 8 batch-3 sheets (buttons, controls, nav, rewards, HUD bars, progress bars, popups, panels) with `tools/asset-audit/slice-ui-sheets.py`. Audit only, not exported or connected.
- Runtime copies of 64 sliced UI pieces plus 21 transparent single icons: `assets/ui/{buttons,controls,nav,hud}/*.png` (30 + 14 + 8 + 12) and `assets/ui/icons_ext/*.png` (21, longest side 256 px), listed in `assets/asset-manifest.json` (`group: ui-export`). Not yet referenced by game code. Made by `tools/asset-audit/export-ui.py` (run after `export-runtime.py`).
- Complete asset library audit: `tools/asset-audit/scan-library.py` (measures every image file), `tools/asset-audit/write-audit-docs.py` (writes the docs), `monetise-ikasi-artwork/asset-inventory.json`, `docs/COMPLETE_ASSET_INVENTORY.md`, `docs/ASSET_CATEGORIES.md`, plus new audit sections in `docs/ASSET_ISSUES.md` and `docs/ASSET_MAPPING.md`.
- Runtime copies of the remaining sliced UI groups: `assets/ui/{rewards,progress,popups,panels}/*.png` (8 + 16 + 14 + 29).
- Phase 2 asset correction and preparation (dev tooling in `tools/asset-audit/p2-*.py` and `ocr-scan.swift`; work area `art-pipeline/`, images git-ignored, manifests and reports tracked): masters made read-only with a SHA-256 baseline, processing log, 8 matted achievement badges (`assets/ui/achievements/`), 14 walk sheets cut into 552 frames and normalised to one reference height, character manifest (35 characters; `customer_walk_g` and `_i` corrected to employees), building-state registration with per-state scale and anchor, alignment overlays, trademark register with build exclusions and fictional replacement references, and a validation script.
- `docs/ASSET_CORRECTION_REPORT.md`, `docs/CHARACTER_MANIFEST.md`, `docs/BUILDING_VARIANTS.md`, `docs/TRADEMARK_REPLACEMENTS.md`, `docs/PWA_ICON_REPORT.md`.
- `assets/icons/`: valid 192 and 512 PNG launcher icons (any) and maskable 192 and 512, built from the supplied logo on a code-drawn background (temporary branded fallback).
- Character animation integration (prepared, not wired into the renderer): `assets/characters/` (35 characters, full and half-size atlases for walk in four views, idle, work busts, sit, static, plus `characters.json`), `src/character-anim.js` (`CharacterLibrary`, `CharacterAnimator`, direction mapping, depth sorting), `src/character-config.js` (timing and suggested business cast for kota takeaway, barber shop, car wash, hair salon, spaza shop), `tools/asset-audit/p3-*.py`, `tools/character-anim-test.mjs`, `tools/character-viewer.html`, and `docs/CHARACTER_ANIMATION_REPORT.md` listing missing and inconsistent animations. The procedural renderer is unchanged.
- Character animation corrections after review: side-walk frames drawn facing the wrong way are flipped about the anchor so no clip turns around mid-step (13 sheets checked, 9 corrected); the E/W facing table that had several characters walking backwards is replaced by per-frame detection plus a hand-read label per character; mother_child side view keeps only the 3 consistent frames (child-only and swapped-order frames dropped); work busts have their hard waist cut faded out (`bottomFadePx`).
- `docs/CHARACTER_MISSING_SHOTS.md` (generated by `tools/asset-audit/p3-missing-report.py`): every missing state/view and too-short cycle per character and per business. The animation manager now appends the atlas build hash (`build` in `characters.json`) to image URLs and fetches `characters.json` uncached, so a stale cached atlas cannot be paired with new data; `tools/character-viewer.html` widens its cells for wide sprites such as the mother and child group (the 130 px cell clipped them) and always loads the newest manager.
- Phase 4A character artwork production planning (no art generated, no game code changed): `docs/CHARACTER_ARTWORK_PRODUCTION_PLAN.md`, `docs/CHARACTER_SHOT_CHECKLIST.md` (generated by `tools/asset-audit/p4-shot-checklist.py` from `tools/asset-audit/p4-production.json` and `characters.json`), `docs/CHARACTER_ANIMATION_STANDARDS.md`.
- Character production decisions (`docs/CHARACTER_DECISIONS.md`): keep duplicate-comparison pairs separate and on hold awaiting visual identity confirmation; temporarily remove `cus_mother_child` from `BUSINESS_CAST.hair_salon` pending blocked seated group artwork; preserve outlined and painterly art styles; confirm release order (spaza, kota, barber, car wash, hair salon). Updated `src/character-config.js`, `docs/CHARACTER_ARTWORK_PRODUCTION_PLAN.md`, `docs/CHARACTER_SHOT_CHECKLIST.md` and `tools/asset-audit/p4-production.json`.
- `tools/asset-audit/p4-identity-compare.py`: read-only side-by-side identity sheets for the two duplicate-comparison pairs (output git-ignored in `art-pipeline/p4/`), referenced from `docs/CHARACTER_DECISIONS.md`.
- Owner identity decisions on the duplicate comparisons: driver lunch and khaki hat are different people (hold released); worker food is a pose of the construction worker (no animation of its own, never on screen together). Updated `tools/asset-audit/p4-production.json` (`identity`, `poseOf`, `exclusiveWith`), `p4-shot-checklist.py` (new "not needed" status), the checklist and the production plan (139 shots, 908 frames, 0 on hold). Corrected the identity lines for both pairs.
- Spaza interior: the shopfront room is themed as a spaza shop using the 11 supplied interior props (drinks fridge, chest freezer, wall shelves, display, snack, bread and water racks, soda crates, storage boxes, weighing scale, shopping baskets). Staff stand behind the counter and customers wait in front of it. The existing procedural counter and till stay as the payment point. New `src/interior-config.js` (prop types and themes), `src/renderer/props.js` (sprite drawing with procedural fallback), `assets/world/props/` (exported by `tools/asset-audit/p5-props-export.py`) and `docs/SPAZA_INTERIOR.md`. `src/map.js` applies active themes and adds `customerTiles`; `src/visitor.js` sends customers to those tiles first. Economy, progression and room rules are unchanged. Service worker cache bumped to v0.8.
- Township world: the player's spaza sits on an owned lot beside Main Road, with a taxi route, School Street, a taxi stop with vendors, 10 homes, a repairs kiosk, 62 street props, two available vacant plots and two locked future-business sites (kota at 25,000 and barber at 75,000 total revenue, shown as pale previews). Buildings and plots are selectable on tap/click with an info card and owned/available/locked outlines and badges; buying plots and second businesses are not implemented. Roads and yard paths are walkable corridors; buildings and props are solid and depth-sorted per isometric column. New `src/world-config.js`, `src/world.js`, `src/renderer/world.js`, `src/ui/world-panel.js`, `src/format.js` (`formatMoney`, `CURRENCY_SYMBOL`), `assets/world/township/` (made by `tools/asset-audit/p6-township-export.py`), `tools/township-layout-check.mjs` and `docs/TOWNSHIP_WORLD.md`. Switch off with `TOWNSHIP_WORLD.enabled`.
- Touch controls: one-finger pan, tap to select, two-finger pinch zoom (Pointer Events; mouse, wheel and arrow keys unchanged); the camera can no longer be dragged off the map.
- Inventory ledger for shop businesses: `src/inventory.js` (purchases, storeroom and shelf limits, restocking, all-or-nothing sales with duplicate protection, revenue, COGS by weighted average cost, daily close, stock value, low-stock status; integer cents, no game state) and `src/business-config.js` (spaza catalogue of 12 products with Rand balancing defaults, start cash, opening stock budget, assistant, customer and restock settings, strings). `tools/business-ledger-test.mjs` runs 25 transaction checks.
- Playable spaza shop (`src/business.js`, `src/ui/business-panel.js`, `docs/SPAZA_BUSINESS.md`): township runs start with R5,000 cash, buy R1,421.00 of opening stock from it, own the shop (no build charge) and hire Thandi (`emp_shop_assistant`, R100/day). Customers ask for what is on the shelves, the assistant quotes the real total and the sale goes through the ledger; out-of-stock visits are walk-outs that cost reputation. The assistant keeps shelves topped up from the storeroom and waits at the counter. **🏪 Shop** opens a dashboard with cash, stock value, today's and yesterday's revenue, COGS, gross profit, expenses and net profit, low stock, and per-product ordering. Low-stock and sold-out warnings. Daily profit now subtracts COGS. Client projects are switched off for the spaza (`clientProjects: false`). The briefing describes the spaza instead of the office game.
- Spaza customers (`src/customer.js`, `docs/SPAZA_CUSTOMERS.md`, `tools/customer-test.mjs`):
  - **Who.** Customers are now library characters: the approved `cus_gogo_brown_shawl`, `cus_mother_child`, `cus_schoolgirl` and `cus_bucket_hat_rainbow`, plus `cus_courier`, `cus_khaki_hat_floral`, `cus_businesswoman` and `cus_construction_worker`. Each has a profile with likes, spending money, item count, patience and walking speed.
  - **Visit.** They walk in from four street entry points (taxi rank, Main Road west and east, the taxi route), queue outside the door when the shop is full, browse the display that holds what they want, pick a basket that fits the shelf and their budget, wait for a counter spot, pay, and walk off to a street exit. They fade in and out at the street.
  - **Leaving without buying.** Customers may leave with nothing (sold out, too dear, just looking, or a missing item) and say why.
  - **Animation.** Only each character's own walk cycle and neutral walk frame are used; the procedural figure remains the fallback.
  - **Config.** New settings in `SPAZA_BUSINESS.customers` (roster, `maxInside`, `browseTicks`, `patienceTicks`, chances, `maxSameCharacter`), plus `display` and `spoken` per product. Customer entry points are in `TOWNSHIP_WORLD.plan.customerEntries`, and the spaza layout gains `browseTiles` (`room.browsePositions` in `src/map.js`).
  - **Routes and movement.** Street routes are cached while still walkable. Visitors snap onto path nodes instead of overshooting at 4× speed.
  - **Balance.** About 10% fewer sales per day than counter-only customers (7.6–7.9 against 8.6).
  - Service worker cache bumped to v0.11.
- Main game UI for township runs (`docs/GAME_UI.md`):
  - **Top HUD.** Logo, live cash, player level with XP bar, day with day-progress bar, pause and speed buttons, a notifications bell with an unread count, and settings.
  - **Bottom navigation.** Businesses, Inventory, Build, Missions, Employees and More open panels in a side sheet docked on the right, so the township stays visible. Badges show low stock and missions ready to claim.
  - **Panels.** Shop finances and locked sites with unlock progress. The stock list with item art, plus a buy-stock view (quantity stepper, cost, cash after, confirmation for large orders). Back-yard land purchase. Missions with claimable XP. Employee cards with portraits, status, energy and mood. Settings (music, sound effects, speed, text size, minimap, restart). Notification log, how to play, and about and credits (MIT attribution). Shop upgrades, new businesses, hiring, save game and achievements are labelled **In development**.
  - **Player progression.** XP comes from real sales and takings plus claimed mission rewards; there are 15 levels and 10 missions (`src/progress-config.js`, `src/progress.js`). New plain-data state: `G.progress` and `G.notices`.
  - **Modules.** `src/ui-config.js` (art, copy and limits), `src/ui/ui-kit.js`, `src/ui/sheet.js`, `src/ui/game-ui.js`, `src/ui/ui-settings.js`, `src/ui/game-panels/*`, `src/notices.js` and `styles/game-ui.css`.
  - **Shared code.** `src/expansion.js` (`buyExpansion`) is used by both the land popup and the Build panel. `orderLimits()` and a `quiet` option for `orderProduct()` were added to `src/business.js`. `showToast()` reports every toast to listeners (`onToast`) with a tone.
  - **Interaction.** Tapping a character opens their employee card; `B` opens Build and `H` opens Employees.
  - Service worker cache bumped to v0.12.
- Save system, idle income and player progression for township runs (`docs/SAVE_SYSTEM.md`):
  - **Save.** A versioned, checksummed save in `localStorage`. It keeps cash, the stock ledger, staff, land and plots, missions, achievements, XP, notices and the last active time. The previous good save is kept as a backup, and damaged saves fall back to it; damaged text is kept aside. There are migrations (v1 → v2), and saves from newer versions are refused. A second tab becomes read-only, bankruptcy deletes the save, and restart deletes it with confirmation.
  - **Autosave.** Every 30 seconds, when the app is hidden or closed, and 1.5 s after stock orders, land purchases, rewards and day closes. A saved game skips the welcome and picker and continues where it stopped.
  - **Idle income.** While away (up to 8 hours, one game day per hour), the shop trades through the live customer decisions and ledger sales. Customers are 0.75 × the shop's measured live arrival rate. Wages, rent and loan interest are charged. It stops when stock runs out, after a whole day without a sale, or when cash runs out. There is no income without stock. Each absence is paid once: `lastActiveAt` only moves forward. A "Welcome back!" summary pauses the game.
  - **Progression.** Five ranks (Hustler, Entrepreneur, Business Owner, Mogul, Tycoon) replace the per-level titles. XP is now +5 per sale (was +10) with higher level thresholds. There is a new "hold R2,500 of stock" mission, and "first profitable day" now counts closed profitable days. There are 14 tiered achievements, awarded once with XP, using the `assets/ui/achievements` badges. The More menu's Save game and Achievements entries now open working panels.
  - **Code.** New modules: `src/save-config.js`, `src/save-format.js`, `src/offline.js`, `src/save.js`, `src/save-events.js`, `src/ui/game-panels/save.js` and `src/ui/game-panels/achievements.js`. `business.js` gains `restoreBusiness()`, `staffSnapshot()`, day stats and live demand counters. `expansion.js` gains `applyExpansion()` and `restoreExpansions()`. `floorplan.js` gains `getPurchasedExpansionIds()`. `ui-kit.js` gains `infoDialog()`. `main.js` starts new and saved runs through one `beginRun()`.
  - **Tests.** `tools/save-test.mjs` (22 tests).
  - Service worker cache bumped to v0.13.
- Business expansion framework (`docs/BUSINESS_FRAMEWORK.md`):
  - **Catalogue.** `src/business-catalog.js` describes all five township businesses in the approved order: spaza shop, kota takeaway, barber shop, car wash and hair salon. Each entry has its own plot, unlock requirements, operating costs, products or services with prices, stock it uses, equipment, staff, customer types, upgrade path and asset references. Assets are referenced by exact library ids, and each one carries a ready, blocked or missing status. The spaza points to `SPAZA_BUSINESS`, so nothing is duplicated.
  - **What is playable.** Only the spaza. The other four are configuration only: each lists the systems it still needs (for example more than one business at once, recipes, service queues, vehicles, clean building art).
  - **Rules.** `src/business-registry.js` holds pure rules for upgrades, unlock requirements, opportunity state, plot purchase and hiring slots.
  - **Ownership.** `src/empire.js` adds `G.empire` (owned businesses, their plot, upgrades and day opened). `getBusinessDef()` now returns the definition with owned upgrades applied, so the ledger, customers, restocking, idle income and the UI all see the same capacities.
  - **Spaza upgrades (playable).** Storeroom racks: R1,500, storeroom +50%. Second drinks fridge: R2,200, needs the racks; doubles the cold drink and water shelves, raises their demand by 20%, and costs R8 a day in electricity, added to daily costs. The building picture does not change, because the level 2–4 spaza art is blocked.
  - **Plots.** Plots have prices in `world-config.js`, and `buyPlot()` exists. A plot is only for sale once its planned business can be opened, so none can be bought yet.
  - **Hiring.** Hiring status shows each role, how many are filled and why no one can be hired: one person per character, and the spaza's only shop-assistant character is Thandi.
  - **UI.** The Businesses panel lists the five businesses with Owned / Coming soon and the requirements still to meet. A new Business opportunity sheet shows the plot, unlock progress, cost to open, running costs, menu or services, stock, staff, customers, upgrades and artwork status. In the Build panel, the "In development" upgrade entries are replaced by the working upgrades, and plots show price, planned business and why they are not for sale. The Employees panel's hiring placeholder is replaced by the hiring status.
  - **Save.** Format v3 adds `empire`. Older saves migrate to the spaza owned with no upgrades. Ownership is restored before the ledger is fitted, so larger upgraded shelves survive a reload.
  - **Tests.** `tools/business-catalog-test.mjs` (15 tests) checks the catalogue against `characters.json`, `township.json` and the files on disk, and runs the registry rules. `tools/save-test.mjs` now has 24 tests.
  - Service worker cache bumped to v0.14.
- Agents with a `characterId` are drawn with their sprite animation (walk and idle) when the character library has loaded, falling back to the procedural figure; the character library now loads at startup.
- Agents can have a `stationRoom` they return to when idle instead of wandering; an agent already standing at a work position of a visitor's room serves from there.
- Business counters can serve several customers at once (one per customer spot); customers no longer take staff spots in rooms that have customer spots. Other rooms still take one visitor at a time.
- Service worker cache bumped to v0.10 with the new modules precached.

### Changed
- Township runs hide the office HUD, side panel, keyboard hints, agent panel, old shop dashboard, build/hire panel and minimap; none of them is removed, and the minimap can be turned back on in Settings. The spaza turns off the office tutorial tips and company-level intro cards (`officeTutorial: false`). The building info card uses the new panel style.
- Currency is the South African rand: `CURRENCY_SYMBOL` is `R` and `formatMoney(amount, { cents: true })` gives `R1,250.00` (grouping fixed to commas regardless of device locale). The HUD cash and revenue show cents; build and expansion costs, hire salaries and signing fees, marketing budget, rent, raise requests, the agent finance summary and debt use the helper. Older strings elsewhere (project cards, events, the office game-over valuation, some analytics) still show `$`; the loan dialog and the spaza bankruptcy screen were moved to rands later (see Fixed).
- `trademark` / `excluded_from_build` flags in the three source asset manifests; `build_exclusions` in `assets/asset-manifest.json`.
- `tools/asset-audit/build-asset-manifest.py` — dev-only script that regenerates the manifest (needs Python, Pillow, numpy, scipy).

### Changed
- Game start (township on): the company picker offers only the spaza; the spaza is prebuilt on the lot and charged its normal build cost (1200) at start; the camera opens on it. The office entrance marker is hidden. Expansions can list their own corridors. The equipment panel closes on `pointerdown` so taps work. Service worker cache bumped to v0.9.
- `manifest.json`: icons now point to real PNG files (`assets/icons/`, purposes `any` and `maskable`) instead of the 1200x630 `og-image.jpg` declared as 192 and 512. No game code, `LICENSE` or `README.md` changes.

### Visual identity
- New start-up for every run, using the Monetise iKasi artwork from `new assets/` (originals not committed; runtime copies made by `tools/asset-audit/export-brand.py`, mapping in `docs/BRAND_ASSETS.md`):
  - A **loading screen** shows the logo badge over the township illustration. Its progress bar counts real file loads (character, prop and world manifests and images, tracked by `src/loading.js`) and shows short loading messages. It hands over as soon as loading stops, with no minimum time; if something never answers, the game opens anyway after 20 s.
  - A **splash screen** shows the township-to-city artwork (`Township_transforming_into_busin…_db1c957d.jpg`) with its illustrated "Monetise iKasi" title and "From Local Hustle to Global Empire." banner, plus Play (Continue when there is a save) at the bottom centre, with no dark overlay. It fades into the game.
- A saved game is still put back at start-up, but its clock (and the time-away summary) starts when the player taps Continue instead of behind the splash.
- The welcome briefing and business picker in township runs are restyled to cream panels with the spaza illustration. The title is now "Monetise iKasi", with new copy, and the upstream GitHub/Discord links are hidden (not removed).
- Branding: page title, description, Open Graph/Twitter tags and share image, favicons and the Apple touch icon, theme colour, the office HUD label, the HUD logo (new game icon) and the console banner. In `manifest.json`: name, short name, description, colours, landscape orientation and the new icon set (`assets/icons/app/`, `any` and `maskable`). The TeamDay canonical URL and `og:url` were removed, since the game's own domain is not known yet.
- Design tokens in `styles/brand.css` (orange, golden yellow, rich green, teal/turquoise, warm cream, dark ink, fonts, radii, shadows, spacing). `styles/game-ui.css` uses them, and has new `mi-btn-teal` and `mi-btn-green` buttons and a visible keyboard focus ring.
- Android launcher, adaptive icon, Play Store and splash-icon images were prepared in `assets/icons/android/` for when an Android project exists.
- Service worker cache bumped to v0.17, with the new screens, styles and brand images precached.

### Business ownership
- **New games start with R5,000 and no business** (`src/new-game-config.js`): no shop, plot, equipment, stock, staff or income. This replaces the earlier R2,500 empty-shop start. Nothing earns until the player buys a business, sets it up and opens it.
- **Business marketplace** (Businesses panel) with all five businesses in the approved order, each showing price, cost to open, availability (For sale, Cannot afford with the shortfall, Locked with what is missing, Coming soon, Owned). The Details sheet adds the purchase price, equipment, minimum opening stock, cash after buying, estimated rent, wages, utilities, customers and takings per day, and unlock requirements. Figures are balancing values in `src/business-catalog.js` (`equipment`, `setup.minStockValue`, `estimates`, `operating.rentPerDay`) and plot prices in `src/world-config.js`. The spaza costs R1,200 for the premises and about R2,700 to open.
- **Purchase:** Buy asks for confirmation, checks funds, pays, registers the owner, marks the plot owned, logs the transaction and saves. A business cannot be bought twice, and cash cannot go below zero. Only the spaza can be bought; the others stay "Coming soon".
- **Business states:** Purchased, Under setup, Ready to open, Open, Temporarily closed. The new Business sheet (Manage) has a setup checklist: buy each item of equipment, stock the shelves to the minimum value, hire the shop assistant, then Open for trade. An open business can be closed temporarily and reopened.
- **Economy gating:** customers, sales, idle income and stock warnings only happen while a business is open. Shop rent starts when a business is owned, wages when staff are hired. Office systems stay off before anything is owned. Every purchase, hire, opening and closing is written to `G.empire.log`; lifetime expenses are kept in the ledger.
- **Portfolio:** each owned business shows its status, purchase price, amount invested, value, takings, expenses, net profit, employees and upgrades.
- **Onboarding:** the welcome briefing explains the R5,000 start. Start opens the marketplace directly (no company picker in township runs), and a getting-started checklist runs until the first sale. Two new missions: buy your first business, and open it. The Inventory, Employees (now with a Hire button) and Build panels explain what to do when nothing is owned yet.
- **Save version 4.** Existing players keep their spaza **open**, fully equipped, on owned land, with cash, stock and staff unchanged. Only new games use the new rules.
- New tests: `tools/ownership-test.mjs` (14), plus v3 → v4 migration and setup round-trip tests in `tools/save-test.mjs`. Service worker cache bumped to v0.20.

### Spaza premises levels
- **Five premises levels** for the spaza: small spaza, bigger spaza, mini supermarket, improved mini supermarket, supermarket. Each costs cash (R5,000 to R50,000), needs total takings (R8,000 to R100,000), and raises shelf and storeroom space, customer traffic and daily running costs. The business sheet gains a Premises card with the current level, how customers shop, the next level's cost and effects, the upgrade button and the reason when it is refused. Details in `docs/SPAZA_PREMISES.md`.
- **The shop grows on its lot:** a 3×2 kiosk at levels 1–2, a 7×5 walk-in shop at levels 3–4, an 8×7 market at level 5 (new `spaza_market` interior made from the existing props). An upgrade rebuilds the room with builders; customers come back when the work is done.
- **Level 1 is drawn from the owner's cut-away art** (`assets/world/scenes/spaza_small_*.png`, exported by `tools/asset-audit/p7-scenes-export.py`): the exterior before purchase or while closed, the empty shop until it is equipped and stocked, then the stocked shop. Staff show through the window. Other levels keep the procedural rooms because their art carries brand marks.
- **Save version 5:** every owned business starts at premises level 1 with nothing spent on premises. New tests: premises rules in `tools/ownership-test.mjs` (18 tests), v4 → v5 migration and level round-trip in `tools/save-test.mjs` (30 tests). Service worker cache bumped to v0.21.

### Kota takeaway (stage 1)
- **More than one business at once.** Food businesses keep their ledger in `G.ledgers[id]`; staff carry `businessId`; each business pays its own premises rent, wages and upkeep at day close, and the spaza's ledger books the rest as before. Spaza customers are served only by spaza staff.
- **The Kota takeaway is playable** once unlocked (R25,000 takings, level 5, owns the spaza): buy the site, buy the fryer, griddle, prep counter and drinks fridge, stock ingredients, hire Sipho the cook and open. Customers arrive along School Street, order at the hatch, wait while the cook prepares the order from its recipe, then collect and pay. Customers who give up waste the food cooked for them; items that cannot be made are lost sales. Upgrades: second fryer (two orders per cook) and outside benches. New `src/kitchen.js` (rules), `src/food.js` (runtime), `src/food-customer.js`, the Kitchen panel (`src/ui/game-panels/kitchen.js`), `tools/kitchen-test.mjs` (15 tests) and `docs/KOTA_BUSINESS.md`.
- **Drawn from the owner's image 1** (`assets/world/scenes/kota_1_building.png`, exported by `tools/asset-audit/p7-scenes-export.py`), placed on the site like a world building with the cook seen through the hatch.
- **Save version 6** adds `ledgers` and staff `businessId`; older saves load with every employee at the spaza. After a reload the Kota's staff start at its door. The Kota does not trade while the player is away but its daily costs are charged. Service worker cache bumped to v0.22.

### Kota food-joint staff walk cycles
- **Walk cycles for all eight food-joint staff** (`emp_kota_fj_*`), cut by `tools/asset-audit/p9-kota-fj-walk.py` from the new 8-direction × 6-frame sheets in `monetise-ikasi-artwork/characters/animations/new animations/` and registered as `states.walk` in `characters.json`. Static poses stay as the idle fallback; idle, work, sit and rest still do not exist. One centered sheet (`emp_kota_fj_prep_braids`) is cut by alpha bounds, not a uniform grid. Thabo's walk sheet was replaced with the regenerated `#_Thabo_—_Corrected_Walking_5d68cb42.png`. Its tongs are steady in seven directions, but in the north row they switch hands between frames 1 and 2 (see below).
- **Individual walk frames** for the same eight staff: p9 now also writes all 48 frames per character, as the original pixels (no resampling, soft edges kept), on one feet-aligned cell size per character, to `art-pipeline/frames/kota-fj-walk/<id>/walk_<direction>/00–05.png` (`walk_south` … `walk_southeast`; regenerable, not committed). Each character's `states.walk` in `art-pipeline/kota-cast-manifest.json` records the source file, grid, frame size, direction per row, frame paths, transparency, review status and known limitations. Only near-invisible background specks (alpha ≤ 3) more than 12 px from a figure are left out. The runtime atlases are unchanged.
- **Needs review:** Thabo (`emp_kota_fj_cook_cap`), whose tongs switch hands in the north row (also listed as a warning in `characters.json`), and Sbu (`emp_kota_fj_kitchen_beanie`), whose west stride has near-duplicate frame pairs. Neither has been repaired.
- `tools/asset-audit/p3-export.py` leaves walk states written by p9 to p9.
- **Eight-direction walking:** `src/character-anim.js` now plays all eight views for characters whose walk atlas has them (the eight food-joint staff). New `dirFromDelta8` gives each of the pathfinder's eight tile moves its own view, with hysteresis set by `CHARACTER_TIMING.directionHysteresisDeg`. Characters with four views keep the existing mapping.
- **Load failures:** if a character's atlas fails to load, the animator draws that character's own idle or static pose and logs the failed path once.
- `tools/character-anim-test.mjs`: timing checks for every view an atlas has, plus checks for the eight-direction mapping, each staff member's own atlas, stopping on the static pose, and the load-failure stand-in.
- **Limits:**
  - The walk ends at the door: the kitchen interior is not walkable, so from there staff are placed on their post.
- **Staff walk in:** Kota staff with a walk cycle, when hired or restored from a save, now appear on the pavement `staffArrivalSteps` (5) grid steps from the door (`staffArrivalPoint` in `src/world.js`). They walk to the door with the existing pathfinding, then take their post (`Agent.returnToStation`). Static-only staff, or any case without loaded character data or a path, are placed as before. While walking in they are not yet on shift. The cast's walk sheets are now preloaded. Service worker cache bumped to v0.23.
  - Five of the eight walk sheets dress the character differently from their static pose (`docs/KOTA_CAST.md`).
- `src/character-anim.js`: frame-boundary snap so 6-frame cycles time evenly at 0.9 s (floating-point accumulation slipped one tick per cycle).

### Kota franchise flagship (stage 5)
- **Premises level 5 for the Kota** (R180,000 after R750,000 takings): upgrades the flagship to franchise operations (reusing `kota_4` art) with 5× stage 1 traffic, up to 24 customers at once and 60% static customer share.
- **Three new cast roles at fixed stations**: branch manager (+30% prep speed, +10% tip), franchise chef (cooks + 30% prep speed) and delivery rider (+15% delivery fee/tip, 35% shorter collection pause).
- **New upgrade**: delivery scooters and dispatch (R12,000, R20/day, level 5) unlocks the branch manager and delivery rider and lifts takeaway demand.
- **Two franchise static customers** (`cus_kota_fc_blazer_bag`, `cus_kota_fc_teen`) added to `staticRoster` at level 5. All 56 Kota cast figures are now integrated.

### Kota full restaurant (stage 4)
- **Premises level 4 for the Kota** (R90,000 after R350,000 takings): renovates the mini restaurant into the full restaurant from images 7 and 8 (`assets/world/scenes/kota_4_{building,open}.png`, layout and theme `kota_4`, 10 × 10), with 3.6× stage 1 traffic and 55% static customer share.
- **Four new cast roles at fixed stations**: restaurant manager (+25% prep speed, +8% dine-in tip), senior chef (cooks + 25% prep speed), host (takes orders, 50% shorter pauses) and senior server (+12% dine-in tip, 30% shorter collection pause).
- **New upgrade**: host stand and POS (R6,000, R12/day, level 4) unlocks the manager, host and senior server and lifts sit-down demand.
- **Eight full-restaurant static customers** (`cus_kota_fr_*`) added to `staticRoster` at level 4.

### Kota mini restaurant (stage 3)
- **Premises level 3 for the Kota** (R45,000 after R150,000 takings): renovates the food joint into the mini restaurant from images 5 and 6 (`assets/world/scenes/kota_3_{building,open}.png`, layout and theme `kota_3`, 10 × 10), with 2.6 times stage 1 traffic and 50% static customer share.
- **Four new cast roles at fixed stations**: head cook (cooks + 20% prep speed, needs second fryer), server (10% dine-in tip on collected orders + faster collection, needs self-service dining tables), counter cashier (takes orders, needs till) and pass assistant (makes chips and drinks, needs chip warmer).
- **New upgrade**: self-service dining tables (R3,500, R8/day, level 3) lifts full kota and russian & chips demand by 15% and unlocks the server.
- **Eight mini-restaurant static customers** (`cus_kota_mr_*`) added to `staticRoster` at level 3.

### Kota food joint (stage 2)
- **Premises level 2 for the Kota** (R18,000 after R60,000 takings): the shop is renovated into the food joint from the owner's images 3 and 4 (`assets/world/scenes/kota_2_{building,open}.png`, layout and theme `kota_2`), with 1.8 times the traffic.
- **Four new roles from the Kota cast, posted at fixed stations**: cook (stove), prep assistant (25% faster cooking, needs the prep counter), cashier (takes orders, shorter pauses, needs the new till upgrade) and kitchen assistant (makes chip and drink orders, needs the new chip warmer upgrade). Roles carry `minLevel`, `needs` and a `cast`; hiring reports `premises_level` and `needs_equipment`. Posted staff never walk; Sipho moves to the grill.
- **Static customers**: 40% of food-joint arrivals are one of eight food-joint customers who appear at the counter or the window, order, collect and fade out.
- Scenes support foreground pieces with a `depth` and a `slabTiles` box (`src/renderer/scene.js`).
- Build → Upgrades lists the upgrades of every owned business; Kota upgrades had no purchase button before.
- Tests updated for cast roles, static customers and the Kota's second level.

### Kota cast (stages 2–5)
- **56 Kota staff and customer figures** cut from the seven new character sheets with `tools/asset-audit/p8-kota-cast.py` (cut list `p8-kota-cast.json`; figures found from the alpha channel, one uniform scale per sheet, children kept at their drawn size, masters unchanged) and added to `assets/characters/characters.json` by `p3-export.py` as static-only characters under `assets/characters/kota/{staff,customers}/<stage>/`, each tagged with its stage and job role. They are registered, not yet used in play: every sheet has one standing pose per person, so none can walk, work or sit. Inventory, cut list, stage assignment and states in `docs/KOTA_CAST.md`; missing shots in `docs/CHARACTER_MISSING_SHOTS.md`.
- `p3-export.py`: a static figure is marked as carrying a baked ground shadow only when it has one. Figures with no shadow were wrongly marked, so the game would have drawn none under them (5 existing static staff are corrected).

### Balance
- The spaza lost about R25–37 a day even when run well. Customers walk 50% faster (`walkSpeedMult` 1.8 → 2.7), because walking, not the counter, limited how many were served, and selling prices are 10% higher, rounded to 50c (bread R19.00 → R21.00). Over 73 simulated days a reordering player now gains about R24 a day. Ledger and customer tests read prices from the config instead of fixed amounts. Details in `docs/SPAZA_BUSINESS.md`. Service worker cache bumped to v0.16 so installed copies get the new prices.

### Performance
- Graphics setting (Settings → Graphics: Auto, Fast, Smooth), stored on the device. Fast draws world sprites, props, characters and the ground with low image-smoothing quality; Auto picks Fast on touch screens. With the CPU throttled 4× (mid-range Android estimate), the median frame went from 33 ms to 17 ms. Smooth keeps the previous look.

### Stabilisation
- `tools/township-measure.mjs`: plays a fresh township game in headless Chrome as an attentive player and prints each business's daily books, plus cash that moved outside them. Baseline in `docs/balance.md`: the spaza makes about +R9 a day; the Kota at level 1 loses about R90–170 a day because only about 5 of its 19 expected customers can appear (its 6-character roster allows one copy of each on the map).
- The AI CEO is hidden in township runs: the welcome briefing's AI CEO button is no longer shown and does nothing if reached. It played the office game (office rooms, unattached hires, land and loans) with the player's cash. Office runs keep it.
- Township runs no longer end at R1,000,000 total revenue. The office win (a "thriving fashion store" toast and a startup-valuation screen in dollars, which came back every game day after Keep Playing) is skipped when `G.businessRun` is set; progression continues through missions and premises levels.
- The Kota's Business opportunity sheet no longer throws while building (it read the spaza's `products` list, which the Kota does not have). It now lists the Kota's menu with prices.
- Buying a food business no longer takes the money when its premises cannot be placed on the site. The premises are placed first; on failure the record, ledger and plot are put back, nothing is paid, and the sheet says the site is blocked (`premises_blocked`).
- The owner no longer serves spaza customers in township runs (`servesSpaza` in `src/simulation.js` matched the owner, who has no business). Measured effect: the spaza goes from about +R9 to about −R12 a day (`docs/balance.md`); balancing follows separately.
- The spaza's "Today" expenses show only the shop's own costs (R120 at level 1), the same share its ledger books at day close, instead of every business's costs (R315 with a level 1 Kota). New `shopDailyCosts()` in `src/simulation.js`.
- Kota sales now earn XP and count towards missions and achievements (customers served, takings, best day, profitable days, days trading). Only the spaza's ledger was read before. Day-count goals use the business with the most days, so they are not doubled.
- Township reputation keeps its fractions at day close. It was rounded to a whole number every day, which wiped out the 0.25 a paid customer adds, and the owner alone counted as a hire for the daily decay. Measured: a spaza's reputation now climbs from about 35 to 43 over 12 days. Office runs are unchanged.
- Idle income for a game left open in a background tab: autosaves while the tab was hidden stamped "last active" every minute, so on return almost no time counted as away. Saves in a hidden tab now keep the stamp from the moment it was hidden (`src/save.js`).
- **Every open business trades while the player is away.** The Kota used to sell nothing while away but was still charged its rent and wages, and with the spaza closed no time passed at all. Time away now runs each open business on one clock (`runAway`, `shopTrader`, `foodTrader` in `src/offline.js`). Kota customers order from the menu with the live order choice, the kitchen uses ingredients by recipe, and sales are capped by what its cooks can make. A business that sells out stops on its own; the clock stops when all have stopped or cash runs out. Closed businesses still pay rent and wages. The welcome-back summary lists each business when more than one traded, and its wording no longer assumes the spaza. The spaza's own idle results are unchanged (all 35 existing save tests pass). New tests in `tools/save-test.mjs` (40).
- Service worker cache bumped to v0.24 so installed copies get the stabilisation fixes.
- Kota customers no longer hold a hatch spot while they walk in from the street (about 250 ticks), which kept the two spots reserved while customers already there queued. They take a free hatch or waiting spot when they arrive. Queuing customers leave two waiting spots for people whose food is being made, and a customer whose order is already cooking waits at the hatch instead of walking aside and back (`src/food-customer.js`).
- Spaza customers free the counter sooner: the wrap-up after paying is `wrapUpTicks` (12, was a fixed 30) and customers queuing outside the kiosk re-check every `counterRetryTicks` (15, was 30). Office visitors are unchanged.
- **Level 1 businesses now make a profit (stabilisation phase 3).** Spaza counter lines [32, 28, 24] → [16, 12, 10] ticks. Kota hatch lines [28, 24] → [18, 14], collection 20 → 12, up to 14 customers on the map (was 8) and up to 3 copies of a character (was 1). Prices and costs are unchanged. Measured over 12 days with one employee each: spaza about +R80 a day alone, Kota about +R60 alone, together +R39 and +R57 (were −R11 and −R162). See `docs/balance.md`.
- `tools/township-measure.mjs` prints why spaza customers left.
- Service worker cache bumped to v0.25.

### Business books (economy step A)
- **Each business keeps its own books, line by line.** Running costs are worked out per owned business in the new `src/finance.js`: wages (its own staff), rent (its premises rooms), utilities and upkeep. They are charged once a day at close and booked to that business's ledger, and the cash charged is their sum (`townshipDailyCosts`), so the two can no longer differ. A township run no longer pays office costs or the spaza room's rent when only the Kota is owned. `shopDailyCosts()` and `foodDailyCosts()` are replaced. Each business's own costs, and so its profit, are unchanged (`docs/balance.md`).
- Purchase, equipment, upgrade and premises spending is booked as capital for the day (`capitalCents`) and never counted in net profit. Stock bought stays a purchase; it reaches profit as cost of goods when sold or wasted.
- Ledgers keep their last 30 closed days (`history`, `FINANCE.historyDays`) and lifetime totals by cost line (`stats.costs`); the portfolio adds cost of goods, running costs by line and stock bought. Days closed while away are included.
- Save version 7: adds the history; older saves keep their lifetime running costs, and the split by line starts at the next day close (`docs/SAVE_SYSTEM.md`).
- `tools/finance-test.mjs` (11 tests) and `tools/finance-check.mjs` (headless game: daily and total cash reconciliation, charge equals the cost lines, wages equal salaries, a closed Kota still pays, stock reconciliation, history survives a reload). New `docs/FINANCE.md`.
- **Financial dashboard** in Businesses → Manage: money today (takings, stock bought, capital, running costs due, cash), today's profit and loss line by line (gross profit, wages, rent, utilities, upkeep, net), yesterday, the last 30 days (a profit or loss bar per day, improving / steady / falling trend, best and worst day, totals), investment, and lifetime figures by cost line. Strings in `src/ui-config.js`.
- Service worker cache bumped to v0.26 (precaches `src/finance.js`).

### Player-set prices (economy step B1)
- **Each business sets its own prices.** Every spaza product (Inventory → product) and Kota menu item (Kitchen) has a price control between 80% and 130% of the market price, in 50c steps, with a reset to market price. It shows how many customers who want the item will pay that price, the margin, and a warning when the price is below cost or too dear. New `src/pricing.js`, `src/ui/game-panels/price-control.js`, `setItemPrice()` in `src/ownership.js`, `PRICING` in `src/business-config.js`.
- Customers react: above the market price fewer take an item (each customer has their own limit, tuned so the market price is the most profitable price per item), footfall follows the business's price level, and reputation per sale rises with fair prices and falls when prices are more than about 17% over market. Lower prices let a customer's budget buy more. This works the same live and while away. A Kota order is charged the price shown when it was ordered.
- Save version 8 adds the prices; older saves load at market prices (`docs/SAVE_SYSTEM.md`).
- `tools/pricing-test.mjs` (14 tests, including the profit by price level); `tools/finance-check.mjs --price-share` checks in the real game that every sale is charged at the player's prices and that prices survive a reload. At market prices the measured profit is unchanged (`docs/balance.md`).
- Service worker cache bumped to v0.27.

### Equipment wear and maintenance (economy step B2)
- **Equipment wears down each trading day** (`perDay + perSale × today.sales`) and can be serviced back to 100% condition from Businesses → Manage. New `src/maintenance.js` (pure rules), `src/equipment.js` (runtime, slowdowns, servicing), `MAINTENANCE` in `src/business-config.js`, and `wear` entries in `src/business-catalog.js`.
- **Effects of wear:** below 50% condition, service or cooking equipment slows work linearly up to ×1.6 (toast warning); at 0% (broken), slowing equipment runs at ×2 and items that `needs` it are taken off sale until serviced (Kota menu items via `workingFittings`; spaza `soft_drink` and `milk` need `drinks_fridge`).
- **Servicing & books:** paid on the spot from cash (`callOut + perPoint × (100 − condition)`), logged as `'maintenance'` (not capital), and booked to `today.maintenanceCents` / `lifetime.maintenanceCents` so day close includes it in `expensesCents` and `netCents` without double-charging. Dashboard shows `Equipment maintenance` in today's P&L and lifetime figures, and `Running costs due at close` excludes maintenance already paid.
- Save version 9 adds `condition` per owned business and `maintenanceCents` on day/history/stats (`docs/SAVE_SYSTEM.md`).
- `tools/maintenance-test.mjs` (12 tests) and updated `tools/finance-check.mjs` (services the drinks fridge on day 5, reconciles cash/books/reload).
- Service worker cache bumped to v0.28 (precaches `src/maintenance.js` and `src/equipment.js`).

### Stock spoilage by batch (economy step B3)
- **Perishable stock spoils by delivery batch (FIFO).** Spaza bread (4 days), milk (6) and eggs (10), and Kota quarter loaves (4), polony (6), Russian sausage (7), cheese (7) and eggs (10) declare `shelfLifeDays` in `src/business-config.js` and track deliveries in `batches: [{ qty, daysLeft, costCents }]`. Oldest stock is sold or cooked first (`src/spoilage.js`).
- **Day-close expiry & books:** at day close (live and while away), batches age by 1 day; expired units are removed from stock and booked to `wasteCents` and `cogsCents` so gross profit pays for spoilage and stock reconciliation (`held = bought − cogs`) stays exact. Business dashboard shows `Spoiled / wasted` for both spaza and Kota, and a warning toast fires when spaza stock spoils.
- Save version 10 adds `batches` and spaza `wasteCents`; older saves seed fresh batches for held perishable stock (`docs/SAVE_SYSTEM.md`).
- `tools/spoilage-test.mjs` (8 tests); `tools/finance-check.mjs` and `tools/township-measure.mjs` verified with spoilage active.
- Service worker cache bumped to v0.29 (precaches `src/spoilage.js`).

### Unpaid wages and low-cash warnings (economy step B4)
- **Payroll & unpaid wages (`src/payroll.js`, `PAYROLL` in `src/business-config.js`):** when cash at day close cannot cover a business's wages after fixed costs, wages go unpaid (`wagesCents = 0` in both the charge and the books, keeping cash and books reconciled). Unpaid staff lose 0.25 mood/day, work 20% slower per unpaid day (at the spaza counter and Kota kitchen), and quit after 3 consecutive unpaid days.
- **Low-cash warnings:** when cash covers fewer than 2 days of combined running costs, a warning banner appears in Businesses → Manage and a warning toast fires at day close.
- Save version 11 adds `unpaidDays` on staff snapshots (`docs/SAVE_SYSTEM.md`).
- `tools/payroll-test.mjs` (6 tests); all 91 unit tests and `tools/finance-check.mjs` pass.
- Service worker cache bumped to v0.30 (precaches `src/payroll.js`).

### Service business ledger (economy step C)
- **Pure service-business ledger (`src/service-ledger.js`):** ready-to-wire accounting and daily capacity rules for the planned Barber Shop, Car Wash, and Hair Salon (`createServiceLedger`, `buyConsumables`, `consumableValueCents`, `canPerformService`, `serviceCapacityPerDay`, `performService`, `closeServiceDay`). Integrates with `src/pricing.js` and `closeLedgerDay` (`COST_LINES`, `maintenanceCents`, 30-day `history`).
- `tools/service-ledger-test.mjs` (5 tests covering all three planned service businesses).
- Service worker cache bumped to v0.31 (precaches `src/service-ledger.js`).

### Multi-employee recruitment and workforce management (Phase 1)
- **Workstation capacity (`src/business-catalog.js`, `src/business-registry.js`):** per-business `workstations` (`from` equipment/upgrades + `byLevel` premises) and role `stations` replace single-slot role caps; any number of employees can share a role while stations are free.
- **Spaza roles (`src/business-config.js`, `src/config.js`, `src/business.js`, `src/simulation.js`):** added Cashier (`spaza_cashier`, faster service, limited by tills), Stock assistant (`spaza_stock_assistant`, larger restocks, does not serve), and Supervisor (`spaza_supervisor`, counter speed bonus).
- **Kota and service businesses:** multiple cooks, cashiers, prep assistants and servers share Kota workstations; multiple concurrent order takers (`src/food-customer.js`) and post offsets (`src/agent.js`); planned service businesses (`barber_shop`, `car_wash`, `hair_salon`) configured with multi-role workstations.
- **Recruitment, dismissal and reassignment (`src/ownership.js`, `src/ui/game-panels/employees.js`):** added `dismissStaff`, `checkReassign` and `reassignStaff`; updated Employees panel with total headcount, payroll, per-business workstations, headcount by role, Move and Dismiss controls.
- **Saves & verification:** save version 12 (`hiredDay` on staff, v11 migration), `docs/WORKFORCE.md`, `tools/workforce-test.mjs` (17 tests) and `tools/workforce-check.mjs` (headless Chrome live check). Service worker cache bumped to v0.32.

### Automation tiers (workforce Phase 2)
- **Four tiers bought once with in-game Rand** (`AUTOMATION` in `src/business-config.js`), in order. No real money and no subscriptions:
  - Basic Staff Automation (R4,000) fills jobs left by a quit and required jobs with no one in them.
  - Smart Operations Automation (R12,000, level 4) services worn equipment and reorders low stock and ingredients.
  - Advanced Business Automation (R35,000, level 6) adds one hire into a free workstation when customers walked away and the business is profitable.
  - Multi-Branch Automation (R90,000, 2 businesses) runs automation at every open business instead of one chosen business.
- **Limits:** automation runs once after every live day close and only at open businesses. It never spends more than the player's daily limit or below their cash reserve. It uses the normal hire, order and service checks, so workstations, equipment, premises levels and storeroom space still apply.
- **UI:** an Automation section in the Employees panel shows status, the last run and anything held back, the on/off switch, the limit and reserve choices, the branch choice, and the tiers to buy.
- **Code:** `src/automation-rules.js` (pure) and `src/automation.js`. Payroll quits record a vacancy. `checkHire` and `hireStaff` accept `avoidNames`, so a replacement never takes the leaver's name.
- **Saves & verification:**
  - save version 13 (`empire.automation`, v12 migration, cleaned on load);
  - `docs/AUTOMATION.md`, `tools/automation-test.mjs` (12 tests) and `tools/automation-check.mjs` (headless Chrome live check);
  - service worker cache bumped to v0.33.

### Business growth (phase 1: progression view and items by level)
- **Items by premises level:**
  - spaza products with a `minLevel`: maize meal and pilchards (level 2), toiletries and nappies (level 3), fresh vegetables and frozen chicken (level 5);
  - Kota dishes by stage: double russian kota (2), wings and chips with a new chicken-wing ingredient (3), family platter (4), combo with drink (5).
  - Locked items aren't stocked, ordered or bought. Ledgers keep an entry for every item, so no save migration is needed.
- **New dishes** are ordered by their `appeal` when a customer's likes don't name them.
- **Growth plan panel** (Business panel → Growth plan) shows:
  - recent performance, and each premises level with its investment, requirements and real changes (customers, room, shelf and storeroom space, workstation places, new items, new jobs, running cost);
  - an estimate and payback for the next level, labelled as an estimate;
  - every fitting with the places and jobs it adds.
- **Code:** `levelFacts`, `growthPreview`, `fittingFacts` and `growthEstimate` (`src/business-registry.js`), and `getGrowth` (`src/empire.js`).
- Spaza level 2 is renamed "Improved spaza".
- **Docs and tests:** `docs/GROWTH.md`, `tools/growth-test.mjs` and `tools/growth-check.mjs`. Service worker cache bumped to v0.34.

### Barber shop (growth phase 2: the service-business engine)
- **The Barber Shop is playable** on the barber plot (R75,000 total revenue, level 7, owns the Kota). Buy it, buy the chair, clippers, mirror station and steriliser, stock supplies, hire a barber and open.
- **Service businesses run on the order engine:** a service is a menu item (chair time, the fittings it needs, the supplies it uses); barbers are its cooks; a receptionist takes the money. `isOrderModel` replaces the food-only checks. Services can need an upgrade as well as equipment.
- **Served in a chair:** customers book in at the counter, sit in a free chair once their barber starts, are worked on only while seated, then pay and leave (`kitchen.seated`, interior `seatTiles`).
- **Growth:** three premises levels (barber shop, with reception, barber lounge), one more chair per level (two at the lounge), a receptionist and senior barber, and new services with their own fittings and supplies (hot towel shave, fade with design, colour and fade). Upgrades: second chair, waiting bench (customers wait 40% longer), reception desk, hot towel cabinet, professional clippers (services 20% quicker), colour station. New supported upgrade effects: `patienceMult`, `serviceSpeedMult`.
- **Premises** are drawn procedurally until barber interior art is supplied (themes `barber_1`–`barber_3`); the barber building art gives way to the room once it is bought.
- **Panels:** the Kitchen panel shows services, barbers at work and supplies for a service business; the Business panel says "Buy supplies" and "Services and supplies".
- **Balance:** measured with `tools/township-measure.mjs --business barber` (about 5 customers and +R70 a day with one barber at the starting reputation; `docs/balance.md`). Marketplace estimates updated to match.
- **Docs and tests:** `docs/BARBER_BUSINESS.md`, `tools/barber-test.mjs` (9 tests) and `tools/barber-check.mjs` (headless Chrome); catalogue, ownership and workforce tests updated now the barber is playable. Service worker cache bumped to v0.35.

### Barber shop level 2 balance
- **Fixed a gridlock in busy barber shops:** finished customers walked back to the counter to pay and held their chair until a counter spot freed, while booked customers held the counter until a chair freed. Customers now pay in the chair.
- **Barbers no longer wait for the walk:** a customer takes a free chair as soon as they have booked, and a free barber starts on whoever is already seated. One barber now serves about 8–9 customers a day instead of 5.
- **Level 2 pays when it is staffed sensibly:** customers ×2.2 (was 1.6) with up to 24 on the map; level 3 ×3.2 with 30; up to five of each customer character on the map (the old limit capped every level at 12 people). Measured over 10 days at the starting reputation: level 2 with one barber +R251 a day and two +R210, but three barbers and a receptionist lose R112 a day. Level 3 is not yet tuned.

### Fair money trouble
- **Cash no longer goes negative for running costs.** At each day close, bills are paid as far as cash goes. Unpaid rent, utilities and upkeep become **arrears** owed by that business, and are paid first at the next close. Wages are paid after the bills (unpaid staff still lose mood and quit after 3 days).
- **The landlord warns, then closes.** Every day with arrears shows the amount owed and how long is left. After 3 days the landlord closes that business until it is paid. **Pay** buttons in Businesses and in the business's Manage panel pay what cash covers; once cleared, the business can reopen.
- **Bankruptcy is no longer instant.** A township run ends only after 7 days owing money with no business trading, with a red countdown banner and daily warnings. Going below R0 no longer ends the run, and there is no automatic loan.
- **Optional fixed-fee loan:** borrow R1,000–R20,000 (up to half of what you have invested), repay it plus 15% in 4 instalments, one every 5 days. All terms are shown before you agree. A missed instalment stays due with a late fee, and early repayment costs nothing extra.
- **Books stay honest:** each business books only what it paid that day, including arrears it cleared. Loans are not takings, and repayments are not running costs. The away summary lists loan repayments and what happened (arrears, closures, quits).
- **Save version 14:** adds arrears, landlord closure, loan and bankruptcy countdown; office debt in an old save becomes a no-fee loan. `docs/FINANCE.md`, `docs/SAVE_SYSTEM.md`.
- **Tests:** `tools/distress-test.mjs` (13) and `tools/distress-check.mjs` (headless Chrome); save and automation tests updated for v14; `tools/growth-check.mjs` trades for 5 days instead of 3 (new spaza lines can sell none in 3 days). Service worker cache bumped to v0.37.

### Selling back to recover
- **Sell stock back:** from a business's Manage panel, unopened stock that does not spoil goes back to the wholesaler at 60% of what it cost. The dialog lists each item with its refund and cost; tap an item to keep it. The total is shown before you agree.
- **Sell equipment:** each equipment card has a **Sell** button paying 40% of the price × its condition. Equipment is needed to trade, so selling from an open business closes it (you are told first); the card then offers **Buy**, and the business reopens once the item is bought again.
- **Books stay honest:** stock sold back is booked as a purchase return (the refund off stock bought, the loss in cost of goods), equipment as a capital return (never profit). Cash, profit and stock held still reconcile. `docs/FINANCE.md`.
- **Tests:** `tools/resale-test.mjs` (6) and `tools/resale-check.mjs` (headless Chrome). Service worker cache bumped to v0.38.

### Estimates before decisions
- **Hiring asks first:** a confirmation shows the wage, the headcount in that role, the business's wages and all running costs before → after, and how many days cash covers before → after (with a warning when it will not cover one day).
- **Buying shows the effect:** equipment, fittings and premises levels show the cost, any new running cost, the cash left and how long cash then lasts.
- **Prices show the trade-off:** an estimate per 10 customers who want an item (how many buy and the gross, against the market price), and the share of usual customers who come with all your prices. Menus and services show it too.
- **Stock warns early:** every product and ingredient shows how many days it lasts at your average sales, and perishables warn how many may spoil before they sell. The order view shows both after the order, so an order too big to sell in time shows before you pay.
- Every number is labelled as an estimate; actual results come from the day close. `docs/DECISIONS.md`.
- **Tests:** `tools/forecast-test.mjs` (10) and `tools/decisions-check.mjs` (headless Chrome). Service worker cache bumped to v0.39.

### End-of-day report
- **Day N report:** at each day close a toast gives the day's net across your businesses, and **Businesses → Day N report** shows each business's actual results: takings, cost of goods and gross, the running costs paid line by line, net profit, customers served and lost, waste, maintenance, then totals and cash.
- **Why sales were lost:** lost sales are counted by reason for the day (out of stock, too dear, over budget, waited too long, not on the menu, just looking), each with what to do about it.
- **What went unpaid:** bills that could not be paid that day, what the business owes in total, and unpaid wages, with a note that unpaid bills are not in net profit.
- Saves keep the day's lost reasons and the unpaid note (optional fields, no version change). `docs/FINANCE.md`.
- **Tests:** `tools/day-report-test.mjs` (7) and `tools/day-report-check.mjs` (headless Chrome). Service worker cache bumped to v0.40.

### How busy staff are, and when equipment will break
- **Staff workload:** while a business is open, the game counts how much of the time each role is actually working (serving, moving stock, cooking, taking orders). Employee cards show today's share, and the day report shows every role's, e.g. *Shop assistant: busy 23% of the open day, idle most of the day (wages paid for waiting)*, or *barely a pause* when customers may be waiting.
- **Equipment forecast:** each equipment card estimates, at your average sales, how many trading days until the item slows work and until it is likely to break; once worn, how long until it breaks (in warning colour at 3 days or fewer).
- Saves keep the day's staff time (optional field, no version change). `docs/WORKFORCE.md`, `docs/DECISIONS.md`.
- **Tests:** `tools/day-report-test.mjs` (10), `tools/forecast-test.mjs` (11) and `tools/workload-check.mjs` (headless Chrome). Service worker cache bumped to v0.41.

### Decision scenarios
- `tools/scenario-check.mjs` (helpers in `tools/scenario-lib.js`) plays ten decisions from fresh games in headless Chrome: overstaffing, understaffing, excessive pricing, underpricing, stock shortage, overstocking, premature expansion, poor investment, maintenance neglect and a successful recovery. Each checks the outcome and what the player is told before (estimates) and after (day report, toasts). Days use a seeded random stream, so a baseline and a decision see the same customers.
- Findings in `docs/SCENARIOS.md`: dear prices pay only while reputation is ignored (over a week they lose reputation, customers and half the gross profit); stock estimates were too pessimistic after a stock-out (fixed below).
- `tools/township-measure.mjs --business barber` takes `--level`, `--staff` and `--verbose` (visitor states and room tiles). Service worker cache bumped to v0.36.

### Stock estimates ignore days an item was sold out
- "Lasts about N days", the spoilage warning and the order estimate now average sales over the open time the item had stock, so a stock-out no longer makes the estimate too pessimistic (a soft drink sold out for half a day: 3.5 a day instead of 2.5). Until an item has had stock for a quarter of a day (`FORECAST.minStockedDays`), the average since opening is used. Time away counts too.
- Saves keep each product's and ingredient's in-stock time (optional `inStock`, no version change). `docs/DECISIONS.md`.
- **Tests:** `tools/forecast-test.mjs` (13) and a stock-out step in `tools/decisions-check.mjs`. Service worker cache bumped to v0.42.

### Barber lounge (level 3) pays
- Barbers start only on a customer already in a chair. Before, a barber could take on someone still looking for a chair and stand idle while the chairs filled with customers no one was working on, so extra barbers barely helped and the day report showed them as busy.
- At level 3 the fade with design and the colour and fade are asked for only by customers who like them, and lounge customers have 30% more to spend (new premises effect `budgetMult`). Level 3 with three barbers went from about −R63 to +R133 a day, with two barbers +R290, with one +R309. Level 1 also earns more (about +R198 a day, was about +R104).
- Known limit: the upgrades pay back slowly, because a chair is held while its customer walks over from the counter (`docs/balance.md`). `docs/BARBER_BUSINESS.md`.
- **Tests:** `tools/barber-test.mjs` (10) and two checks in `tools/barber-check.mjs`. Service worker cache bumped to v0.43.

### Barber shop grows with more chairs
- The barber shop now has 2, 4 and 6 chairs at levels 1–3 (was 2, 3 and 4), and levels 2 and 3 have a third place at the counter to book in. The barber lounge costs R32,000 (was R40,000).
- Customers move better through the shop: a free counter place goes to the waiting customer nearest it (the Kota's hatch too), and a booked customer who finds every chair taken waits on the spot nearest a chair.
- Each upgrade now pays: one barber makes about +R200 a day at level 1, +R317 at level 2 and +R496 at level 3, so level 2 pays back in about four months of game days and level 3 in about six. `docs/BARBER_BUSINESS.md`, `docs/balance.md`.
- Service worker cache bumped to v0.44.

### More reliable live checks
- `tools/growth-check.mjs` now checks stock against the save itself and allows for sales that happen in the brief moment after a reload before the game is paused.
- `tools/workforce-check.mjs` seeds its trading days (`tools/scenario-lib.js`) so a quiet random day no longer causes a false failure.

### Office lobby no longer drawn in the township
- The office game's lobby (a grey see-through room with a reception desk, labelled "Lobby", beside the spaza) is no longer drawn in a township run: not its floor, walls, label, furniture or minimap block. It stays on the map because shop staff and the owner arrive there and customers fall back to its door, so walking and spawning are unchanged. Rooms to hide are listed in `TOWNSHIP_WORLD.plan.hiddenRooms` (`isHiddenRoom` in `src/world.js`); office runs still draw it. `docs/TOWNSHIP_WORLD.md`. Service worker cache bumped to v0.45.

### Price notes no longer widen panels
- In the spaza's Inventory, the Kota kitchen and the barber's Services, the one-line price estimate under each item widened the whole list instead of being cut short, so the panel scrolled sideways and the end of each line was hidden (up to 135 px on a 1280-wide screen). The item list now keeps to the panel's width (`.mi-products`). Service worker cache bumped to v0.46.

### Coming-soon businesses no longer say several businesses are missing
- The Car Wash and Hair Salon opportunities listed "Running more than one business at once" under "Still to come", and the fallback for a business that cannot be bought said running more than one business was not in the game. Both were out of date: the spaza, Kota and barber run side by side. The item is gone from their lists and the fallback now says the business is not in the game yet. `docs/BUSINESS_FRAMEWORK.md`. Service worker cache bumped to v0.47.

### Starting capital set to R20,000 and starting economy balanced
- New township games now start with **R20,000** (`NEW_GAME.startCash` in `src/new-game-config.js`) and no businesses, employees, equipment, inventory, revenue or debt. Existing saved games are untouched: `beginRun` in `src/main.js` applies `NEW_GAME.startCash` only when `!restored`.
- Two distinct Day-1 business choices are available in the marketplace: **Spaza Shop** (~R7,500 to open: premises R3,500, equipment R3,000, minimum stock R1,000; lower risk, ~R12,500 working capital left) and **Barber Shop** (~R14,900 to open: premises R6,000, equipment R8,700, supplies R200; higher margin, ~R5,100 working capital left). Players cannot buy and open both immediately (R22,400 > R20,000). **Kota Takeaway** (R16,400) unlocks at R25,000 revenue and level 5 from either starting business.
- `opportunity.js` and `ui-config.js` now label actual costs vs estimates, display estimated 3-day working capital alongside cash left after purchase, and show a non-blocking working-capital warning on the card and confirmation dialog when remaining cash will not cover setup or early operating costs.
- Updated `tools/ownership-test.mjs` and `tools/business-catalog-test.mjs`. Service worker cache bumped to v0.50.

### Employee card action buttons aligned
- Aligned the **Find on map**, **Move** and **Dismiss** buttons on employee cards (`styles/game-ui.css`: `.mi-employee .mi-card-tail` now stretches buttons to equal width with centred labels instead of centring each at its own width). Service worker cache bumped to v0.52.

### Checks open a part-stocked spaza at the new minimum stock
- `tools/day-report-check.mjs` and the `stock_shortage` scenario (`tools/scenario-lib.js` `openSpaza`) open a spaza with half its products empty. Since the R20,000 economy raised the minimum opening stock to R1,000, a single unit of each empty item no longer reached it and the spaza never opened. They now fill the stocked products' storerooms first.

### Stock deliveries from suppliers, with auto-ordering
- **Ordering:** stock can now be ordered from suppliers for delivery. An order is paid at once and booked as the business's stock purchases. Its stock reaches the storeroom when the delivery arrives in one of three game-time windows: 08:00–10:00, 12:00–14:00 or 16:00–18:00. Each supplier has 30-minute stops, so busy windows spill into the next one. The instant **Buy** buttons stay and still have no fee.
- **Fees and missed windows:**
  - The delivery fee is part of the stock's cost (landed cost), so cost of goods includes it.
  - A closed business misses its delivery; the delivery moves to the next window with a notification, and is cancelled and refunded after three misses.
  - The player can cancel until the truck is on its way, for a full refund booked as a purchase return.
  - Stock on order counts against storeroom space.
- **Suppliers per business** (fictional names):
  - Kasi Cash & Carry;
  - Sunrise Bakery & Dairy (spaza bread, milk and eggs);
  - Ekasi Butchery & Bakery (Kota meat, bread, cheese and eggs);
  - Fade Pro Barber Supplies.
- **Smart Operations Automation** now auto-orders hourly by each item's settings (on or off, minimum, target, supplier, priority), within a per-business daily limit (default R1,500) and the automation reserve. Its old instant day-close restock is removed.
- **Display:** a new **Deliveries** panel (from Inventory, the kitchen or the services screen) shows each item's stock against its minimum and target, supplier, unit cost, a quote with fee and arrival time, deliveries booked with their status, and the order history. The HUD shows the time of day.
- **Trucks:** no truck is drawn yet. The only truck sprite is trademark-blocked and has one facing; it waits for unbranded art.
- **Saves:** `empire.procurement` is optional, so older saves load with nothing on order.
- **Files and checks:**
  - New: `src/procurement-config.js`, `src/procurement-rules.js`, `src/procurement.js`, `src/ui/game-panels/deliveries.js`, `tools/procurement-test.mjs`.
  - `receiveStock` and `receiveIngredients` are split out of the purchase functions with no change in behaviour.
  - `tools/automation-check.mjs` covers deliveries.
  - Docs: `docs/PROCUREMENT.md`, `docs/AUTOMATION.md`, `docs/SAVE_SYSTEM.md`.
  - Service worker cache bumped to v0.51.

### Auto-restock option for shelves
- Added an **Auto-restock shelves** toggle in the Inventory panel (`src/ui/game-panels/inventory.js`).
- When turned on, shelves are topped up immediately from the storeroom and kept filled automatically on each restock tick (`src/business.js`).
- The setting is saved with the business ledger (`autoRestock` in `src/inventory.js` and `src/save-format.js`).
- Service worker cache bumped to v0.56.

### Spaza profitability audit and Daily Auto-Stock
- **Audit** (`tools/spaza-audit.mjs`, `docs/balance.md`): the spaza's books are correct. Cash moved always equals takings − running costs − stock bought, and no product sells below cost. The losses came from delivery fees on fragmented Smart Operations orders (about R69 a day, 45% of gross profit), staff beyond demand, and cash falling on restock days while the books show a profit.
- **Daily Auto-Stock** (`docs/PROCUREMENT.md`): free for every business from the start and switched on per business, with a daily stock budget (default R1,000) that is a cap, not a target.
  - Product rules: auto, minimum, target, maximum, a daily cap per product, and priority.
  - One delivery per supplier: a low product's order also tops up that supplier's other products below target. The fee is dropped once the order reaches free delivery.
  - Every low product is lifted above its minimum before any is filled to target. Nothing is ordered twice, nothing arrives before the truck, and tonight's running costs are never spent.
  - The budget starts again each morning. Changing it neither places nor cancels orders.
  - Notices: what was ordered, what was deferred and why, the budget reached, a product short 3 days running, a gross profit but a net loss, and most of the budget spent on a slow seller.
  - New **Auto Stock** panel (`src/ui/game-panels/auto-stock-ui.js`), opened from Inventory and Deliveries.
  - Measured over 10 days: net +R69 to +R74 a day (was +R32 with Smart Operations ordering), fees R7 to R15 a day (was R69).
- **Smart Operations Automation** now only services equipment. Stock ordering moved to Daily Auto-Stock; the old per-business limit becomes the auto-stock budget.
- **Per-product books** (`docs/FINANCE.md`): units bought and sold, takings, cost of goods, gross profit and waste per product. Inventory shows price, profit each, margin and units sold, and warns when a price is at or below cost. Manage shows the top three products by gross profit, thin or loss-making margins, and **cash flow today** next to profit.
- Save version 15: auto-stock is switched on where Smart Operations was ordering stock; per-product books start at zero (`docs/SAVE_SYSTEM.md`).
- Tests: `tools/auto-stock-check.mjs` (31 live checks: one day's books from the transactions, budget, priority, cash, storeroom, daily cap, delivery, next day, budget changes, save and reload, panel); `procurement-test` (auto-stock plan), `save-test` (v14 → v15), `automation-check` and `distress-test` updated.
- Service worker cache bumped to v0.57.

### Delivery trucks on the map
- Every booked stock delivery now has a truck on the map:
  - it drives in along the business's road;
  - it parks in front of the shop exactly when the stock reaches the storeroom;
  - it unloads for 2 game hours, then drives off.
- Trucks run to the spaza on Main Road, and to the Kota and barber on School Street. Several trucks at one shop queue back along the road.
- An order now shows as **On the way** (and can no longer be cancelled) from the moment its truck sets off, which can be before its window opens. A truck never sets off before its order was placed.
- Trucks are worked out from the saved orders and the clock, so nothing new is saved and a reload shows them where their timetable puts them.
- **Art:** the teal truck from the owner's vehicle sheet, from a copy with the maker's badge painted out, approved by the owner (`tools/asset-audit/p10-retouch.py`, exported by `p11-vehicles-export.py` to `assets/world/vehicles/`). It faces one way, so it is mirrored for the other side, and every route drives towards the camera side. The minibus and hatchback keep their badges and stay out.
- Auto-ordering still needs Smart Operations Automation.
- **Files and checks:**
  - New: `src/truck-rules.js`, `src/renderer/trucks.js`, `tools/truck-test.mjs`, `tools/truck-check.mjs`.
  - Changed: `src/procurement-config.js` (`trucks`), `src/procurement.js` (`truckDeliveries`, `tradingNow`, on-the-way timing), `src/renderer/index.js`.
  - Docs: `docs/PROCUREMENT.md`, `docs/TRADEMARK_REPLACEMENTS.md` (with `p2-trademarks.py`, `p2-docs.py` and `art-pipeline/trademark-manifest.json`), `AGENTS.md`.
  - Service worker cache bumped to v0.55.

### Spaza level 2 shows the improved spaza
- After upgrading to level 2 (Improved spaza), the spaza kept the level 1 picture, because two of its three level 2 pictures carried brand marks. It now shows the owner's level 2 art:
  - the empty cut-away as supplied;
  - copies of the closed exterior and the stocked cut-away with the Heart-style freezer logo, the cola script on the cold-drinks sign and the IWISA maize-meal bags painted out (`tools/asset-audit/p10-retouch.py`, approved by the owner).
- The picture changes with no rebuild: a scene can name another scene per premises level (`byLevel` in `src/scene-config.js`; new scene `spaza_improved`, resolved in `src/renderer/scene.js`). Level 1 art shows until the new pictures load.
- New images: `assets/world/scenes/spaza_improved_{exterior,empty,stocked}.png` (`p7-scenes-export.py`).
- `tools/milestone-check.mjs` checks that level 2 is drawn with the new art.
- Docs: `docs/SPAZA_PREMISES.md`, `docs/BUSINESS_ART_AUDIT.md`, `docs/TRADEMARK_REPLACEMENTS.md`, `src/business-catalog.js` notes.
- Service worker cache bumped to v0.54.

### Building upgrades unlock by business milestones, with a notice
- **Requirements:** each premises level now needs a milestone of that business: its own takings, customers served, days trading, profitable days, and for higher levels staff, particular fittings and recent profit. Total revenue alone no longer unlocks anything. The conditions per business are listed in `docs/GROWTH.md`. Levels already bought are kept; the rules apply to the next level.
- **Car wash and hair salon:** levels 2 and 3 are configured (requirements, effects, workstation places) but not playable yet. Shisanyama is not added.
- **Detection:** reaching a level is detected automatically, recorded once, and shown once as **BUILDING UPGRADE AVAILABLE!**. The notice gives the stage, what was achieved, the benefits, the cost and any cash still needed, with **View upgrade** and **Later**. An **Upgrade ready** chip appears on the business and in the Businesses list, and a badge appears over its plot.
- **Confirmation:** buying a level now always asks first, including from the business panel, which used to buy straight away. It shows the investment, the downtime (none, or the builders' hours with the business closed), fittings bought separately, the real changes, running costs, what is kept, and the labelled estimate. Short of cash, it says how much more is needed.
- **Saves:** `empire.milestones` and per-business `buildTicksLeft` are optional. Older saves keep every level and are notified once for a level they already meet; a rebuild in progress now carries on after a reload.
- **Files and checks:**
  - New: `src/milestone-rules.js`, `src/milestones.js`, `src/ui/game-panels/milestone-ui.js`, `tools/milestone-test.mjs`, `tools/milestone-check.mjs`.
  - Changed: `src/business-catalog.js`, `src/business-registry.js`, `src/empire.js`, `src/map.js` (`rebuildTicks`), `src/world.js`, `src/save.js`, `src/save-format.js`, `src/main.js`, `src/simulation.js`, `src/ui-config.js`, `src/world-config.js`, `src/renderer/world.js`, `src/ui/game-ui.js`, `src/ui/game-panels/{growth,business,businesses,decision-ui}.js`, `styles/game-ui.css`.
  - Checks that bought levels by setting total revenue now record the milestone instead (`growth-check`, `barber-check`, `workforce-check`, `township-measure`); `e2e-check` buys the fittings level 3 needs; `save-test`, `barber-test` and `ownership-test` updated.
  - Docs: `docs/GROWTH.md`, `docs/SAVE_SYSTEM.md`, `AGENTS.md`.
  - Service worker cache bumped to v0.53.

### Welcome briefing button alignment
- Fixed the **Continue →** button clipping off the right edge of `#mission-modal` (`styles/brand.css`: `width: auto !important` on `#mission-modal > div > :not(#mission-icon)`).

### Owner no longer wanders the township
- The office game's founder ("You") walked the empty land saying office lines such as "Stretching…", and the Employees panel showed it as an owner card with energy and mood bars that did nothing; it never served a customer or did any other work in a township run. It is now not drawn, tapped, shown on the minimap, listed under Employees or moved (`TOWNSHIP_WORLD.ownerOnMap: false`, `isHiddenAgent` in `src/world.js`). It stays in `G.agents` for the systems that refer to it and is not part of the save, so saves are unchanged. With nobody hired, the Employees panel says "No one works here yet." `docs/TOWNSHIP_WORLD.md`. Service worker cache bumped to v0.49.

### Overstaffing scenario uses a truly quiet day
- `tools/scenario-check.mjs` overstaffing played a "quiet" spaza at reputation 20, where two assistants were busy 20–39% of the day depending on the random stream, either side of the 30% idle line; it passed only by luck of the seed and failed once the hidden owner stopped drawing random numbers. It now uses reputation 10 (busy 4–18% on every seed tried). `docs/SCENARIOS.md`.

### Whole-game checks
- `tools/e2e-check.mjs`: plays one run in headless Chrome from a new game (R5,000): buys, builds, equips, stocks, staffs (two roles) and opens a spaza; trades and checks that takings come from sales, stock falls by what was sold, wages equal the staff's pay, net profit = takings − cost of goods − running costs and cash moves exactly as booked; earns and buys premises levels 2 and 3 and hires a third person; buys a Kota and a barber shop and checks each keeps its own books and staff; closes the Kota for a day (no sales, still pays R195) and reopens it; runs out of cash (bills owed, cash never negative, then paid off); saves, reloads the page and finds every business, book, stock line, price and piece of equipment as saved. After each phase it checks data integrity: unique ids, staff only in owned businesses and real roles, equipment only from the catalogue, no negative stock, perishable batches adding up, plots owned.
- `tools/ui-audit.mjs [--width 915 --height 412]`: opens every panel in a new and an established run (34 panels) and clicks every enabled button (about 230); fails when a click changes nothing, a dialog's confirm does nothing, a panel scrolls sideways, the page logs an error or an asset fails to load. Buttons that would end the run are only opened and cancelled.
- `tools/cdp.mjs`: the shared headless Chrome harness; `tools/scenario-lib.js` gains `buyOrderBusiness(id)` (any food or service business) and `finishBuilders()`; `src/ui/sheet.js` exports `currentPanelArg()`.
- `tools/workforce-check.mjs` seeds each trading day inside the call that plays it and expects two servers over both days, since a quiet day can be served by one person (it failed about one run in five). `docs/DEVELOPMENT_WORKFLOW.md`, `AGENTS.md`. Service worker cache bumped to v0.48.

### Fixed
- Spaza runs no longer fire the office game's random events (angel and VC offers, grants, floods, sweat-equity hires). They paused the game with an office dialog around day 13 and moved cash and staff outside the shop ledger. Set by `officeEvents: false` on the spaza; office runs keep them.
- Spaza runs no longer show "Tech Tree: … unlocked!" toasts for office rooms that cannot be built there. The unlock bookkeeping itself still runs.
- The loan dialog, its toasts and the win and bankruptcy toasts use rands via `formatMoney` and say "business" instead of "agency" or "company". The bankruptcy limit in the dialog comes from `BANKRUPTCY_THRESHOLD`.
- The bankruptcy screen in a spaza run shows the shop's name, days, customers served and staff, with advice drawn from the shop ledger (lost customers, daily costs, loan debt), instead of the office "Fashion Store", project count and project advice. Office runs are unchanged. Strings live in `GAME_UI.strings.bankrupt`.
- Service worker cache bumped to v0.15. The worker serves cached files first, so installed copies would otherwise keep the code from before these fixes.
- Loan debt was only mentioned in toasts. The Businesses panel now shows a debt line with the weekly interest rate while the player owes money.

### Removed
- Upstream's Google Analytics (`G-R20WE1ZBV4`), Umami and Fathom scripts from `index.html`: they sent Monetise iKasi players' visits and game events to TeamDay's accounts. `trackEvent` stays as a no-op hook for the game's own analytics later.
- `CNAME` (`tycoon.teamday.ai`): a GitHub Pages deploy would have claimed upstream's domain. Add a new one when the game has its own domain.

## Baseline — upstream Business Tycoon

Forked from `TeamDay-AI/business-tycoon` at commit `7da41dc` ("Add Umami API access to CEO agent for real player analytics"). See upstream history for earlier changes.
