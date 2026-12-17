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
- `tools/asset-audit/build-asset-manifest.py` — dev-only script that regenerates the manifest (needs Python, Pillow, numpy, scipy).

### Changed
- None. Game code, assets, `LICENSE`, and `README.md` are identical to upstream `7da41dc`.

### Removed
- None.

## Baseline — upstream Business Tycoon

Forked from `TeamDay-AI/business-tycoon` at commit `7da41dc` ("Add Umami API access to CEO agent for real player analytics"). See upstream history for earlier changes.
