# Monetise iKasi — Existing Systems Inventory

Catalogue of every major system in the fork, with reuse guidance for the township transform.

**Legend:** ✅ Reuse · 🔧 Extend · 🔁 Replace content · 🆕 Build new · ⚠️ Risk

---

## Engine & runtime

| System | Location | What it does | Verdict |
|--------|----------|--------------|---------|
| Bootstrap / game loop | `main.js` | Init modules, seed lobby/corridors, company picker, rAF loop | ✅ Keep; rebrand hooks |
| Canvas engine | `engine.js` | Resize, pan, zoom, `toScreen`/`toTile`, mouse click/drag | 🔧 Add touch/pointer |
| Global state `G` | `game.js` | Money, agents, projects, buffs, metrics, win/loss | 🔧 Add save fields / township flags |
| Config constants | `config.js` | Tiles, salaries, rooms, companies, speech, economy knobs | 🔁 Retheme + rebalance |
| Service worker | `sw.js` | Precache static assets (prod only) | 🔧 Update asset list for new art |
| PWA manifest | `manifest.json` | Install metadata | 🔁 Rebrand Monetise iKasi |
| Deploy | `.github/workflows/deploy.yml` | Sync main → gh-pages | ✅ Optional keep / later CI |

---

## World & building

| System | Location | What it does | Verdict |
|--------|----------|--------------|---------|
| Tile map | `map.js` | Void/corridor/room, walkable, doors, construction | ✅ Core keep |
| Room placement | `map.js` `placeRoom` | Furniture, work tiles, wall edges, build time | ✅ Keep API; new room defs |
| Corridor paint | `map.js` + `build-mode.js` | Click/drag corridors; adjacency gate for rooms | ✅ Keep (maps to paths/alleys) |
| Rotation | `rotation.js` | Room rotate + door detection | ✅ Keep |
| Floor plans | `floorplan.js` | Start regions + purchasable expansions | 🔧 New township layouts |
| Build mode UI | `build-mode.js` | Ghost preview, hire spawn, placement validation | 🔧 Mobile UX |
| Build panel | `ui/build-panel.js` | Room catalog + hire candidates | 🔁 Spaza buildings / roles |

**Closest retail systems already present**
- `shopfront` room + `shop_assistant` role
- `warehouse` + `warehouse_mgr`
- `fashion_retail` company type with `walkinMultiplier` / retail close boost
- Visitor type `customer` / walk-in browsing

These are the best **extension points** for a spaza shop — not a greenfield retail engine.

---

## Simulation & economy

| System | Location | What it does | Verdict |
|--------|----------|--------------|---------|
| Simulation tick | `simulation.js` | Construction, agents, projects, visitors, day/week | ✅ Keep shell |
| Task assignment | `simulation.js` | Idle agents → waiting projects by office | 🔧 Map to shop tasks |
| Project lifecycle | `project.js` + sim | Multi-phase work → pay/quality | 🔧 Or dual-track with sales |
| Client funnel | `economy.js` `calculateFunnel` | CPC/CR/close → leads/clients | 🔁 Replace with township demand |
| Daily costs | `economy.js` | Rent + salaries + marketing | 🔧 ZAR + spaza cost categories |
| MRR / product growth | `economy.js` | SaaS/AI Lab growth | 🔧 Optional later (apps, stokvel?) |
| Synergies | `config` + `economy` | Cross-office bonuses | 🔧 Remap to shop departments |
| Loans | `game.js` + `ui/loan.js` | Emergency capital, weekly interest | ✅ Keep; retheme (mashonisa / bank) |
| Events | `events.js` | VC, boom, flood, competitor, etc. | 🔁 SA township event pack |
| Win/loss | `game.js` | $1M revenue win; -$5k bankrupt | 🔧 New goals / currency |

**Idle income note:** The game already has passive elements (reputation organic traffic, MRR for some company types, timed day cycle while agents work). True “idle while away” needs **save + offline catch-up** (not present).

---

## Entities

| System | Location | What it does | Verdict |
|--------|----------|--------------|---------|
| Agent class | `agent.js` | Pathing, work FSM, mood/skill/energy/alignment | ✅ Keep; retheme roles |
| Recruitment | `recruitment.js` | Candidate rolls, seniority, HR discount | 🔧 Local labour market |
| Visitors | `visitor.js` | Clients/candidates/walk-ins/customers | 🔧 Spaza customers |
| Pathfinding | `pathfinding.js` | A* on walkable grid | ✅ Keep |
| Team building / standup | `simulation.js` | Alignment meetings | 🔧 Optional community events |
| AI CEO | `ai-ceo.js` | External advisor / auto-play | ⚠️ Optional; network. Hidden in township runs (welcome button and HUD toggle); office runs only |

---

## Progression & content

| System | Location | What it does | Verdict |
|--------|----------|--------------|---------|
| Company types (9) | `config.js` `COMPANY_TYPES` | Start unlocks + bonuses | 🔁 Replace with Monetise identity |
| Tech trees | `progression.js` | Per-type room unlock gates | 🔧 Spaza → supermarket → empire tree |
| Project templates | `config.js` | Office-tagged jobs + pay | 🔁 Stock, suppliers, services |
| Equipment configs | `config` + `equipment-panel` | Strategy knobs on furniture | 🔧 Pricing, stock, suppliers |
| Tutorial hints | `config` + `simulation` | Triggered tips | 🔁 New onboarding copy |
| Level intros | `ui/intro.js` | Stage titles | 🔁 Rebrand |

---

## Rendering

| System | Location | What it does | Verdict |
|--------|----------|--------------|---------|
| Orchestrator | `renderer/index.js` | Clear, layers, depth sort, game-over | ✅ Keep |
| Floor / expansions | `renderer/floor.js` | Procedural tiles + buy zones | 🔧 Sprite floors later |
| Walls | `renderer/walls.js` | Iso wall strips + doors | 🔧 Spaza façades |
| Furniture | `renderer/furniture.js` | ~19 procedural types | 🔁 Illustrated props |
| Agents / visitors | `renderer/agents.js` | Stick-figure procedural people | 🔁 Character sprites |
| Effects | `renderer/effects.js` | Construction, particles, entrance | ✅ Keep |
| Minimap | `renderer/minimap.js` | Overview + pan | ✅ Keep |
| Primitives | `renderer/primitives.js` | Diamond/box helpers | ✅ Keep during transition |

Avatar images under `assets/team/` are **hire-card portraits**, not world sprites.

---

## UI / UX

| System | Location | Verdict |
|--------|----------|---------|
| HUD | `index.html` + `panels.js` | 🔁 Brand, ZAR, mobile layout |
| Side tabs (Projects/Staff/Strategy/Offices) | `panels.js`, `strategy-panel.js` | 🔧 Simplify for mobile |
| Speed controls / keyboard | `ui/speed.js` | 🔧 Touch-first; keep keys as secondary |
| Toasts | `ui/toast.js` | ✅ Keep |
| Cashflow / analytics / floating chart | `ui/*` | 🔧 Later; desktop-heavy |
| Mission + company picker modals | `index.html` + `main.js` | 🔁 Spaza intro; skip 9-type picker or replace |
| Hotkey legend | `index.html` | 🔁 Gesture legend for mobile |

---

## Audio

| System | Location | Verdict |
|--------|----------|---------|
| BGM | `audio.js` + `assets/*.mp3` | 🔁 SA-flavoured tracks when available |
| SFX | `sfx.js` Web Audio procedural | ✅ Keep; retune cues |

---

## Analytics / third-party (fork hygiene)

| Item | Location | Notes |
|------|----------|-------|
| Google Analytics | `index.html` | Upstream ID removed. No analytics script is loaded until Monetise iKasi has its own |
| Umami / Fathom | `index.html` | Upstream IDs removed. `trackEvent` in `src/game.js` stays and does nothing without a script |
| `CNAME` | repo root | Removed (it pointed GitHub Pages at upstream's `tycoon.teamday.ai`); add one when the game has its own domain |
| EvolC / Claude CEO agent | `.mcp.json`, `.claude/` | Upstream tooling — ignore or delete later; not runtime-critical |

---

## What already resembles Monetise iKasi gameplay

1. **Physical / retail growth model** (`fashion_retail`, `ecommerce`, `maker_co`) — volume + walk-ins.
2. **Shopfront + warehouse** room pair — stock + serving floor.
3. **Visitor customers** with patience/satisfaction.
4. **Active management** (build, hire, assign work) + **timed simulation** (idle-ish income while running).
5. **Expansion land purchases** — grow the yard/stoep footprint.
6. **Loans + bankruptcy pressure** — cash hustle tension.

## What does not exist yet

1. Touch / Android-first controls.
2. Full save + offline earnings catch-up.
3. Township layout / spaza art / ZAR localisation.
4. Inventory / SKU / supplier / electricity / crime / social capital systems (if desired).
5. Explicit “idle while closed” loop separate from project workers.
