# Monetise iKasi — Project Audit

**Date:** 2026-12-15  
**Fork:** [iCreativate/monetise-ikasi](https://github.com/iCreativate/monetise-ikasi)  
**Upstream:** [TeamDay-AI/business-tycoon](https://github.com/TeamDay-AI/business-tycoon) (do not modify)  
**Target product:** Monetise iKasi — *From Local Hustle to Global Empire*

---

## 1. Executive summary

Business Tycoon is a mature vanilla-JS isometric office simulator with a complete game loop: build rooms, hire agents, complete projects, manage cash flow, expand land, and progress via a tech tree. There is **no build step**, **no npm dependencies**, and **no full save/load system**.

The engine (canvas, camera, grid, pathfinding, simulation tick) is reusable. Almost all **content, economy vocabulary, and art** are Silicon Valley / SaaS office themed and must be retargeted to a South African township spaza-shop economy without replacing the engine.

**Baseline run (local):** `python3 -m http.server 8765` — mission modal → company picker → Fashion Store start → Day 1, $10,000, reputation 35, isometric lobby rendered. No console runtime failures observed on load.

---

## 2. Repository structure

```
monetise-ikasi/
├── index.html              # DOM UI + CSS + module entry
├── sw.js / manifest.json   # PWA offline cache
├── LICENSE                 # MIT — Copyright (c) 2026 TeamDay AI
├── src/
│   ├── main.js             # Bootstrap + rAF game loop
│   ├── game.js             # G singleton state
│   ├── engine.js           # Canvas, camera, iso coords, mouse input
│   ├── config.js           # ~1400 lines: balance, rooms, companies
│   ├── simulation.js       # Per-tick orchestration
│   ├── economy.js          # Funnel, costs, MRR, valuation
│   ├── progression.js      # Room unlock tech trees
│   ├── events.js           # Random VC/market/disaster events
│   ├── agent.js / visitor.js / project.js / recruitment.js
│   ├── map.js / floorplan.js / build-mode.js / pathfinding.js / rotation.js
│   ├── audio.js / sfx.js / ai-ceo.js
│   ├── renderer/           # Procedural Canvas 2D layers
│   └── ui/                 # DOM panels over canvas
├── assets/                 # BGM MP3s + team avatar webps
├── tools/balance-sim.js    # Node balance simulator
└── docs/                   # This audit set + balance.md
```

**Approx. scale:** ~16.5k lines of JS/HTML/MD (excluding assets). Largest files: `config.js` (~1400), `simulation.js` (~1390), `index.html` (~1248), `economy.js` (~714).

---

## 3. Architecture overview

| Layer | Role | Key files |
|-------|------|-----------|
| Entry | Load modules, wire UI, start loop | `index.html`, `main.js` |
| State | All mutable world/economy/UI flags | `game.js` (`G`) |
| Engine | Canvas size, pan/zoom, `toScreen`/`toTile` | `engine.js` |
| World | Tile map, rooms, corridors, floor mask | `map.js`, `floorplan.js` |
| Simulation | Day/week, projects, visitors, construction | `simulation.js` |
| Economy | Funnel → clients → revenue; daily costs | `economy.js` |
| Entities | Agents, visitors, projects, hiring | `agent.js`, `visitor.js`, `project.js`, `recruitment.js` |
| Render | Iso floor/walls/furniture/agents + depth sort | `renderer/*` |
| UI | HUD, side panels, modals, toasts | `index.html` CSS + `ui/*` |
| Meta | PWA, GitHub Pages deploy | `sw.js`, `.github/workflows/deploy.yml` |

**Data flow (each frame):**

1. `requestAnimationFrame` → `gameLoop` (`main.js`)
2. `smoothZoom()` → `simulationTick(dt)` → `aiCeoTick` → `updateHover()` → `render()`
3. Throttled DOM UI (`updateUI`, strategy, cashflow, minimap)

---

## 4. Rendering engine

- **API:** HTML5 Canvas 2D (`#game`), full window resize.
- **Projection:** Classic diamond isometric  
  - `TILE_W = 64`, `TILE_H = 32`, `WALL_H = 44`  
  - Screen: `((tx - ty) * TILE_W/2) * zoom + camX`, `((tx + ty) * TILE_H/2) * zoom + camY`
- **Art style today:** Fully **procedural** (rects, diamonds, `drawBox`). Agent avatars in `assets/team/*.webp` are used in hire UI, not as world sprites. Furniture is code-drawn, not sprite sheets.
- **Depth:** Furniture + agents + visitors sorted by `x + y`.
- **Layers:** Floor → expansion zones → wall shadows → back walls → entities → front walls → effects → build ghost.

**Implication for Monetise iKasi:** Keep the iso engine. Replace procedural furniture/agents with illustrated 2D sprites over time (see `ASSET_INTEGRATION_PLAN.md`). Do not switch to WebGL/Three.js unless later justified.

---

## 5. Game loop, camera, coordinates, grid

| Concern | Implementation |
|---------|----------------|
| Loop | `requestAnimationFrame`; `dt` capped and scaled by `G.gameSpeed` (0/1/2/4) |
| Camera | `camX`/`camY`; drag-pan; arrow keys; wheel zoom 0.4–2.5 with cursor anchoring |
| Grid | `MAP_W = 50`, `MAP_H = 44`; tiles: `0` void, `1` corridor, `2` room |
| Walkability | Separate `walkable[][]`; walls block edges; doors open on corridor adjacency |
| Floor mask | Purchasable expansion regions via `floorplan.js` |

---

## 6. Building placement and expansion

1. Random floor plan (`l_shape`, `h_shape`, `t_shape`, `u_shape`, `cross`, `wide`).
2. Lobby + corridor seed placed in `main.js`.
3. **Corridor-first build:** paint corridors, then place rooms adjacent to corridors.
4. Rooms have cost, construction ticks, furniture list, work tiles, rotation (0–3).
5. Expansion zones: click → buy land → stamp floor mask → auto corridor strip.

Closest existing content to a retail start: **`fashion_retail`** (shopfront + warehouse + walk-in customers). Still fashion/office themed, not township/spaza.

---

## 7. NPCs, pathfinding, interaction

- **A\*** (`pathfinding.js`): 8-directional, corner-cutting prevented, 3000-iter cap.
- **Agents:** FSM (`idle` / `walking` / `working` / `thinking` / `break`); mood, skill, energy, alignment, seniority; move to work tiles; collision avoidance via occupied-tile set.
- **Visitors:** Separate FSM (enter → queue → seat → converse → leave); types `client` | `candidate` | `walkin` | `customer`; chair claiming.
- **Clicks:** Agent hit-test, interactive furniture → equipment panel, expansion buy popup.

---

## 8. Economy, simulation, progression, save, offline

### Economy
- Starting cash `$10,000`; win at `$1,000,000` total revenue; bankrupt at `-$5,000` (loans first).
- Day = 600 ticks; week = 5 business days.
- Revenue: project completion + funnel (marketing → leads → clients) + walk-ins (retail) + MRR (SaaS/AI Lab).
- Costs: room rent, salaries, marketing, interest.
- Currency is hardcoded USD (`$`) throughout UI strings.

### Progression
- Per-company tech trees unlock rooms by revenue/week/staff gates.
- Diversification / specialize / scale_ops branches.
- Analytics unlock via Data Lab levels.

### Saving
- **No game-state save/load.** Refresh loses progress.
- Only `localStorage` use found: floating chart panel position.
- Restart = full page reload.

### Offline / PWA
- Service worker precaches listed assets (disabled on localhost).
- Manifest + installable PWA metadata present (still branded Business Tycoon).
- Offline play works for cached static files; AI CEO external API needs network.

---

## 9. UI, responsive behaviour, touch

| Area | Status |
|------|--------|
| Layout | Full-bleed canvas + fixed HUD + right side panel (~360px) + bottom-right hotkey hint |
| Responsive CSS | Minimal — company picker grid collapses at 800px / 560px only |
| Input | **Mouse + keyboard only** (`mousedown`/`mousemove`/`wheel`/`keydown`). **No touch / pointer events** |
| Mobile | Declared PWA-capable; **not mobile-first**. Pan/zoom/build will fail or feel broken on touch devices |
| Orientation | Landscape assumed; no orientation lock or landscape prompt |

---

## 10. Licence and copyright

- **LICENSE:** MIT, `Copyright (c) 2026 TeamDay AI`.
- Must be retained in all copies; fork already preserves it.
- Branding (TeamDay Tycoon, tycoon.teamday.ai, analytics IDs) should be replaced for Monetise iKasi **without removing** the MIT notice.
- Recommend dual credit in README: original TeamDay + Monetise iKasi fork.

---

## 11. Dependencies, build, deploy, runtime

| Item | Finding |
|------|---------|
| npm / package.json | **None** |
| Build | None — ES modules from static server |
| Tests / lint | None |
| Deploy | Push `main` → force `gh-pages` (GitHub Pages) |
| Runtime deps | Browser only; optional Umami/Fathom/GA; optional AI CEO HTTP API |
| Node tooling | `tools/balance-sim.js` only (balance experiments) |

**Observed baseline behaviour**
- Loads mission briefing (“Director Briefing”, $10k seed, $1M mission).
- Company picker with 9 types.
- After start: HUD Day 1, cash $10,000, rep 35; lobby/floor visible; projects panel prompts building offices.
- No crash on load/start in local audit session.

**Gaps / risks (not hard crashes)**
- Desktop-centric controls vs Android priority.
- Upstream analytics/CDN scripts still embedded.
- `.mcp.json` / EvolC paths reference original author machine — irrelevant to players, noise for fork.
- No persistence → poor fit for commercial mobile sessions until save is built.

---

## 12. Systems reuse map (summary)

See `EXISTING_SYSTEMS.md` for detail. Short form:

- **Reuse as-is:** engine, pathfinding, map/corridor rules, construction ticks, simulation tick shell, PWA shell, audio plumbing.
- **Extend:** floor plans → township layouts; company types → spaza start; visitor retail loop; loans; events.
- **Replace content:** `config.js` catalogs, copy, procedural art → illustrated assets, currency/locale, company identity.
- **Must build:** mobile touch controls, save/offline progress, spaza-specific economy/idle loop, township art pipeline, SA localisation (ZAR, copy).

---

## 13. Constraints respected by this audit

- No gameplay code changes made.
- No engine replacement.
- No licence removal.
- No placeholder artwork generated.
- Upstream left untouched; work is on fork only.
