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
- `trademark` / `excluded_from_build` flags in the three source asset manifests; `build_exclusions` in `assets/asset-manifest.json`.
- `tools/asset-audit/build-asset-manifest.py` — dev-only script that regenerates the manifest (needs Python, Pillow, numpy, scipy).

### Changed
- `manifest.json`: icons now point to real PNG files (`assets/icons/`, purposes `any` and `maskable`) instead of the 1200x630 `og-image.jpg` declared as 192 and 512. No game code, `LICENSE` or `README.md` changes.

### Removed
- None.

## Baseline — upstream Business Tycoon

Forked from `TeamDay-AI/business-tycoon` at commit `7da41dc` ("Add Umami API access to CEO agent for real player analytics"). See upstream history for earlier changes.
