# AGENTS.md — Monetise iKasi

Guidance for AI coding agents and human contributors working in this repository.

**Product:** Monetise iKasi — *From Local Hustle to Global Empire.*  
**Genre:** 2D township business and economic simulation (landscape, mobile-first, Android first, initial market South Africa, initial business: township spaza shop).  
**Gameplay:** Active business management combined with idle income.  
**Origin:** Fork of [TeamDay-AI/business-tycoon](https://github.com/TeamDay-AI/business-tycoon) (MIT). The repository is currently still the unmodified upstream office simulator; it is being transformed incrementally.

`CLAUDE.md` is upstream's original guidance and is kept as-is for reference. Where it conflicts with this file, **this file wins**.

---

## 1. Hard rules

1. **Work only in this fork** (`origin` = `iCreativate/monetise-ikasi`). Never push to `upstream` (`TeamDay-AI/business-tycoon`). Upstream is fetch-only.
2. **Never push to any remote without explicit approval from the project owner.** Commit locally; ask before `git push`.
3. **Preserve the MIT licence.** Do not edit or remove `LICENSE` (`Copyright (c) 2026 TeamDay AI`) or upstream attribution. New Monetise iKasi copyright lines may be *added* alongside it, never in place of it.
4. **Do not replace the game engine** (HTML5 Canvas 2D, isometric projection, vanilla ES modules).
5. **Do not delete working systems.** Retire by hiding, feature-flagging, or leaving unused. Removal needs explicit approval.
6. **Do not generate placeholder artwork.** Real art is supplied by the owner. Procedural rendering stays as the fallback until then.
7. **No large unrelated changes.** One concern per commit. No drive-by reformatting.
8. **Do not start gameplay redesign** outside an approved roadmap milestone (`docs/TECHNICAL_ROADMAP.md`).
9. Never commit secrets, tokens, `.env*`, or keystores.
10. Do not auto-start a dev server unprompted; start one only when you need to verify and stop it afterwards.

---

## 2. Branches and git

| Branch | Purpose |
|--------|---------|
| `main` | Stable. Mirrors released/approved state. Do not commit directly. |
| `development` | Integration branch for all Monetise iKasi work. |
| `feature/<topic>`, `fix/<topic>` | Short-lived branches off `development`; merge back via approved merge/PR. |

Tag `baseline-upstream-7da41dc` marks the untouched upstream code. Use it to diff what Monetise changed:

```bash
git diff baseline-upstream-7da41dc..HEAD --stat
```

Commit style: [Conventional Commits](https://www.conventionalcommits.org/) — `feat:`, `fix:`, `docs:`, `refactor:`, `chore:`, `test:`. Reference the roadmap milestone in the body when relevant. Update `CHANGELOG.md` for every user-visible or developer-visible change.

Full process: `docs/DEVELOPMENT_WORKFLOW.md`.

---

## 3. Architecture

No build step, no bundler, no framework, no npm dependencies. Static files served over HTTP; ES modules loaded by the browser.

```
index.html → src/main.js → all modules
```

### Runtime flow (per frame, `src/main.js`)
`requestAnimationFrame` → `smoothZoom()` → `simulationTick(dt)` → `aiCeoTick` → `updateHover()` → `render()` → throttled DOM UI updates (`updateUI`, strategy, cashflow, minimap).

`dt = min((now - last)/16.67, 4) * G.gameSpeed` (speed 0/1/2/4).

### Module map

| Area | Files | Notes |
|------|-------|-------|
| State | `src/game.js` | `G` singleton — nearly every module imports it. Township runs save to `localStorage` (`src/save.js`, `docs/SAVE_SYSTEM.md`); new lasting state must be added to the save and given a migration. |
| Engine | `src/engine.js` | Canvas, camera (`camX/camY/zoom 0.4–2.5`), `toScreen`/`toTile`, **mouse + keyboard only** (no touch yet). |
| Config | `src/config.js` | Tile sizes, map size, balance, room/furniture defs, company types, project templates, speech. |
| World | `src/map.js`, `src/floorplan.js`, `src/rotation.js`, `src/build-mode.js` | Tile map (0 void / 1 corridor / 2 room), `walkable[][]`, floor mask, expansions, placement. |
| Pathfinding | `src/pathfinding.js` | A\*, 8-dir, 3000-iteration cap. Node key `(x<<8)\|y` ⇒ **map height must stay ≤ 256**. |
| Simulation | `src/simulation.js`, `src/economy.js`, `src/progression.js`, `src/events.js` | Day = 600 ticks (06:00–20:00 game time in township runs); week = 5 days. |
| Finance | `src/finance.js`, `src/pricing.js`, `src/maintenance.js`, `src/equipment.js`, `src/spoilage.js`, `src/payroll.js`, `src/distress-rules.js`, `src/distress.js`, `src/resale-rules.js`, `src/resale.js`, `src/service-ledger.js` | Running costs per owned business (wages, rent, utilities, upkeep), charged and booked once per day close; in township runs `calculateDailyCosts()` is their sum. Ledgers keep a 30-day `history`; capital is never in net profit. `src/pricing.js`: prices the player sets (`ledger.prices`) and how customers react. `src/maintenance.js` & `src/equipment.js`: equipment wear, slowdowns, breakdowns and servicing (`maintenanceCents`). `src/spoilage.js`: FIFO batch spoilage for perishables (`wasteCents`). `src/payroll.js`: unpaid wages, mood/speed penalties, quitting after 3 unpaid days, and low-cash warnings. `src/distress-rules.js` (pure) & `src/distress.js` (runtime): the township day close (`closeTownshipDay`): cash never goes negative for running costs; unpaid bills become arrears, the landlord closes a business after 3 days of arrears, an opt-in fixed-fee loan, and bankruptcy only after 7 days owing with nothing trading. `src/resale-rules.js` (pure) & `src/resale.js` (runtime): selling non-perishable stock back at 60% of cost (a purchase return) and equipment at 40% × condition (a capital return; the business closes until it is bought again). `src/service-ledger.js`: pure service-business ledger (not wired; the barber runs on the food engine). See `docs/FINANCE.md`. |
| Businesses | `src/business-catalog.js`, `src/business-registry.js`, `src/empire.js`, `src/ownership.js`, `src/new-game-config.js`, `src/business-config.js`, `src/business.js`, `src/kitchen.js`, `src/food.js`, `src/food-customer.js`, `src/automation-rules.js`, `src/automation.js` | Catalogue of all township businesses (spaza, Kota takeaway and barber are playable), pure rules, ownership, status, setup and upgrades in `G.empire`; buying, equipping, hiring, opening and closing in `ownership.js`. A new game starts with cash only. `getBusinessDef()` includes the premises level and owned upgrades. The spaza's ledger is `G.business`; food and service businesses keep theirs in `G.ledgers[id]` (rules in `kitchen.js`, runtime in `food.js`; a service is a menu item, `isOrderModel`). Automation tiers (bought once with game Rand) run at each day close within the player's limit and reserve (`G.empire.automation`). Stock can be ordered from suppliers for delivery in timed windows (`src/procurement-config.js`, `src/procurement-rules.js`, `src/procurement.js`, `G.empire.procurement`); Daily Auto-Stock (free, switched on per business, within a daily budget) orders hourly by per-item rules, one delivery per supplier (`planAutoStock`; panel `src/ui/game-panels/auto-stock-ui.js`); each booked delivery has a truck on the map, placed from the order and the clock and not saved (`src/truck-rules.js`, `src/renderer/trucks.js`); see `docs/PROCUREMENT.md`. Premises levels unlock by per-business milestones (takings, customers, days, profitable days, staff, fittings, recent profit), detected and announced once by `src/milestones.js` (pure rules `src/milestone-rules.js`, notice `src/ui/game-panels/milestone-ui.js`, saved in `G.empire.milestones`). See `docs/BUSINESS_FRAMEWORK.md`, `docs/SPAZA_PREMISES.md`, `docs/KOTA_BUSINESS.md`, `docs/BARBER_BUSINESS.md`, `docs/WORKFORCE.md`, `docs/AUTOMATION.md`, `docs/GROWTH.md`. |
| Entities | `src/agent.js`, `src/visitor.js`, `src/project.js`, `src/recruitment.js` | Agent/visitor FSMs; projects are multi-phase work items. |
| Rendering | `src/renderer/*` | Procedural Canvas 2D: floor → expansions → walls → depth-sorted (furniture/agents/visitors by `x+y`) → front walls → effects → ghost. A room whose theme names a `scene` is drawn from cut-away art instead (`renderer/scene.js`, `src/scene-config.js`), with the people inside drawn between the picture and its front; a scene's `byLevel` swaps in another picture at a premises level on the same footprint. |
| Decisions | `src/forecast.js`, `src/decisions.js`, `src/ui/game-panels/decision-ui.js` | Labelled estimates before hiring, buying, pricing and ordering stock: payroll and running costs, cash cover, days of stock left, spoilage, gross and footfall at a price, and when equipment is likely to slow work and break. See `docs/DECISIONS.md`. |
| Day report | `src/day-report-rules.js`, `src/day-report.js`, `src/ui/game-panels/day-report-ui.js` | Actual results of the last day close per business: books, lost sales by reason (`today.lostBy`), how busy staff were (`today.work`, `workload()`; `docs/WORKFORCE.md`), waste, maintenance and what went unpaid (`today.unpaid`, written by `closeTownshipDay`). See `docs/FINANCE.md`. |
| UI | `index.html` (CSS + DOM), `src/ui/*`, `styles/game-ui.css` | Canvas + DOM overlays; panels are HTML positioned over canvas. Township runs use the game UI (`src/ui/game-ui.js`, `docs/GAME_UI.md`); copy and art paths in `src/ui-config.js`. |
| Audio | `src/audio.js` (MP3 BGM), `src/sfx.js` (Web Audio procedural SFX) | |
| PWA | `sw.js`, `manifest.json` | SW is **disabled on localhost**; production is cache-first. |
| Tooling | `tools/balance-sim.js`, `tools/township-measure.mjs`, `tools/spaza-audit.mjs`, `tools/scenario-check.mjs`, `tools/e2e-check.mjs`, `tools/ui-audit.mjs` | `balance-sim.js`: office game only, inline copy of config numbers. `township-measure.mjs`: plays the township in headless Chrome and prints each business's daily books (`docs/balance.md`). `spaza-audit.mjs`: one spaza's daily books against the cash moved, under one buying style (instant, deliveries or Daily Auto-Stock). `scenario-check.mjs` (helpers in `tools/scenario-lib.js`, loaded by the page): ten player decisions from fresh games, checking outcomes and feedback (`docs/SCENARIOS.md`). `e2e-check.mjs`: one playthrough from a new game to three businesses, checking the books, stock, wages, closing, arrears, data integrity and save/reload. `ui-audit.mjs`: opens every panel and clicks every enabled button. Both use the Chrome harness `tools/cdp.mjs`. |
| Optional | `src/ai-ceo.js` | External AI API; needs network; candidate for disabling. |

### Coordinates
- Isometric: `TILE_W=64`, `TILE_H=32`, `WALL_H=44`, `MAP_W=50`, `MAP_H=44`.
- Gameplay truth is the **tile grid**. Art is presentation only; never derive collision/walkability from sprites.

### Where retail already lives (extend, don't rebuild)
`fashion_retail` company type, `shopfront` / `warehouse` rooms, `shop_assistant` / `warehouse_mgr` roles, visitor `customer`/walk-in flows, `walkinMultiplier`. These are the base for the spaza shop.

---

## 4. Coding standards

- **Language:** vanilla JavaScript, ES modules, `import`/`export` with explicit `.js` extensions. No TypeScript, no bundler-only syntax, no new runtime dependencies without approval.
- **Style:** match the surrounding file — 2-space indent, semicolons, single quotes, `const`/`let`, descriptive camelCase, SCREAMING_SNAKE_CASE for config constants. Keep upstream's banner-comment headers (`// ═══…`) in existing files; use the same in new files.
- **State:** mutate game state through `G` (or the owning module's exported API such as `map.js`). Avoid new hidden module-level globals for game state — they will break save/load.
- **Serializable by design:** new state should be plain data (numbers/strings/arrays/objects, `Set`s documented for conversion). Avoid storing DOM nodes, closures, or class instances in `G` without a documented serializer. (Save/load arrives in Milestone 4.)
- **Config over code:** balance numbers, costs, names, and copy belong in `src/config.js` (or a new config module), not inline in logic.
- **Additive changes:** add new company types, rooms, roles, events, floor plans beside existing ones; hide old ones via availability lists rather than deleting.
- **Rendering:** a draw function should never mutate simulation state. When sprites arrive: sprite if loaded, else existing procedural drawing.
- **Money formatting:** do not add new hardcoded `$`. Once the currency helper exists (Milestone 1), use it. Until then, avoid spreading `$` into new code paths where a shared helper can be introduced.
- **Input:** new interaction code should target Pointer Events (touch + mouse) once introduced; don't add mouse-only features.
- **Performance:** target mid-range Android. No per-frame allocations in hot loops where avoidable; keep `render()` lean; respect the A\* iteration cap.
- **Comments:** explain *why*, not *what*. No commented-out code.
- **Errors:** the game should never hard-crash on missing optional assets; fail soft and fall back.
- **Accessibility/locale:** player-facing strings should be easy to extract later (keep in config or a single strings module, not scattered in logic). Target audience is South African English first.

---

## 5. Testing and verification

No automated test suite or linter exists. Required before every commit:

1. Serve statically: `python3 -m http.server 8000` (or `npx serve .`) and open `http://localhost:8000`.
2. Game loads with **no console errors**; mission → company picker → start works; HUD updates; build/hire panels open.
3. For economy changes: `node tools/balance-sim.js` and update inline constants + `docs/balance.md` if numbers changed.
4. Quick syntax sanity without a browser: `for f in $(git ls-files 'src/*.js'); do node --input-type=module --check < "$f" || echo "FAIL $f"; done`. Browser load remains the source of truth.
5. After PWA-affecting changes (`sw.js`, new precached files), bump `CACHE_VERSION` in `sw.js` and test on a non-localhost origin.

Mobile changes require testing on Android Chrome (landscape).

---

## 6. Documentation map

| Doc | Purpose |
|-----|---------|
| `docs/PROJECT_AUDIT.md` | Baseline architecture/audit |
| `docs/EXISTING_SYSTEMS.md` | System inventory + reuse verdicts |
| `docs/REPLACEMENT_PLAN.md` | Office → township transformation approach |
| `docs/ASSET_INTEGRATION_PLAN.md` | Sprite/audio integration conventions |
| `docs/TECHNICAL_ROADMAP.md` | Milestones and sequence |
| `docs/DEVELOPMENT_WORKFLOW.md` | Branching, commit, review, release process |
| `docs/balance.md` | Economy simulator notes |
| `CHANGELOG.md` | Human-readable history of Monetise changes |

When you change behaviour or architecture, update the relevant doc in the same commit.

---

## 7. Agent working agreement

- Read the relevant doc and source before editing; don't guess at architecture.
- State what you will change before large edits; keep diffs small and reviewable.
- If a task conflicts with a hard rule above, stop and ask.
- Report: files changed, how it was verified, and any risks, at the end of every task.
- Wait for approval at milestone boundaries and before pushing.
