# Monetise iKasi — Technical Roadmap

Recommended implementation sequence **after approval**. No gameplay code changes until then.

---

## Guiding constraints

- Fork only (`iCreativate/monetise-ikasi`); never push to upstream.
- Keep MIT licence + TeamDay copyright.
- Keep Canvas iso engine.
- Do not delete working systems; feature-flag or hide obsolete content.
- Mobile-first Android; landscape.
- No placeholder artwork commits.

---

## Milestone 0 — Audit complete (this phase)

**Status:** Done in docs.

Deliverables:
- `docs/PROJECT_AUDIT.md`
- `docs/EXISTING_SYSTEMS.md`
- `docs/REPLACEMENT_PLAN.md`
- `docs/ASSET_INTEGRATION_PLAN.md`
- `docs/TECHNICAL_ROADMAP.md`
- Local baseline verified (static server, game starts)

---

## Milestone 1 — Fork hygiene & identity shell

**Goal:** The product reads as Monetise iKasi without breaking play.

| Task | Primary files | Notes |
|------|---------------|-------|
| Rebrand title/meta/manifest/HUD | `index.html`, `manifest.json` | Tagline: *From Local Hustle to Global Empire* |
| Currency helper `formatMoney` → `R` | new util + HUD/panels | Replace scattered `$` gradually |
| Add `ikasi_spaza` company type | `config.js`, `progression.js` | Clone/adapt `fashion_retail` |
| Default or single-choice start | `main.js` | Skip 9-card picker or show one path |
| Strip/replace upstream analytics | `index.html` | Privacy + brand |
| README for fork | `README.md` | Credit upstream + MIT |

**Exit criteria:** Playable session branded Monetise iKasi; licence intact; upstream remote unused for pushes.

---

## Milestone 2 — Mobile input & layout

**Goal:** Usable on Android Chrome landscape.

| Task | Primary files |
|------|---------------|
| Pointer events: pan, tap, long-press | `engine.js` |
| Pinch zoom | `engine.js` |
| Build/hire bottom sheets | `index.html`, `ui/build-panel.js` |
| Touch-friendly hit targets (agents, expansions) | `main.js`, `renderer/index.js` |
| Compact HUD; collapse side panel | Done for township runs: `src/ui/game-ui.js`, `styles/game-ui.css` (see `GAME_UI.md`) |
| Landscape hint overlay | `index.html` |

**Exit criteria:** Place corridor/room and hire staff without a mouse; pan/zoom with touch.

---

## Milestone 3 — Spaza vertical slice (gameplay content)

**Goal:** Core fantasy: run a township spaza.

| Task | Approach |
|------|----------|
| Township floor plan | New entries in `floorplan.js` |
| Rooms: counter, shelves, stockroom, (fridge) | `config.js` room defs + unlock tree |
| Roles: owner, cashier, packer | `AGENT_ROLES` + recruitment |
| Customers as primary revenue | Extend visitor/`fashion_retail` walk-in path |
| Ops projects (restock, pay bills) | `PROJECT_TEMPLATES` retarget |
| Day costs (wages, “electricity” stub) | `economy.js` / `ROOM_COSTS` |
| Onboarding copy | Mission modal + tutorial hints |

**Exit criteria:** 10–15 min loop: open shop → serve customers → restock → expand one yard tile → hire one helper. Still procedural art OK.

---

## Milestone 4 — Save, idle, offline

**Goal:** Commercial mobile sessions.

| Task | Notes |
|------|-------|
| Serialize world | `G` + tileMap + rooms + agents + day/tick |
| `localStorage` save slots | Autosave on day change + pause |
| Offline catch-up | Cap simulated offline hours; apply idle sales formula |
| SW precache updates | Include new assets when added |
| Export/import JSON (optional) | Support / debug |

**Exit criteria:** Kill tab → reopen → progress restored; offline elapsed time yields capped income.

**Status:** Implemented for township runs (`docs/SAVE_SYSTEM.md`): versioned `localStorage` save with backup and migrations, autosave (interval, background, transactions, day close), idle trading capped at 8 hours and simulated from real stock and measured demand, ranks, achievements. Not done: export/import, cloud save, saving the office game.

---

## Milestone 5 — Art integration

**Goal:** Illustrated look without engine swap.

Follow `ASSET_INTEGRATION_PLAN.md`:
- Registry + fallback draws
- Spaza façades / props / characters
- PWA icons + OG images
- Licence/NOTICE for third-party art

**Exit criteria:** Vertical slice rooms use real art; missing assets still fallback cleanly.

---

## Milestone 6 — Systems depth & balance

| Task | Notes |
|------|-------|
| Inventory / stock levels | Gate sales when empty |
| Township event pack | Replace VC-centric events |
| Load shedding / cash flow pressure | Use event buffs |
| Balance sim update | `tools/balance-sim.js` + `docs/balance.md` |
| Win milestones in ZAR | Tune `WIN_REVENUE` / staged goals |

---

## Milestone 7 — Ship Android path

| Option | When |
|--------|------|
| PWA install (Chrome Android) | First public test |
| TWA / Play wrapper | When store distribution needed |
| Performance pass | Mid-tier Android devices |

Also: GitHub Pages or other host for web build; keep `gh-pages` workflow or replace with Monetise hosting.

---

## Milestone 8 — Empire layer (later)

- Second businesses via diversification / new floor regions.
- Shared cash + reputation across sites.
- Still one simulation + renderer.

**Status:** Framework prepared (`docs/BUSINESS_FRAMEWORK.md`): business catalogue for all five businesses in the approved order, ownership in the save, unlock requirements, opportunity view, spaza facility upgrades, plot purchase and hiring rules. Only the spaza is playable. Still needed for a second business: more than one ledger running at once, food recipes or service queues, and the art listed per business.

---

## Recommended sequence (short)

```
0 Audit ✓
→ 1 Identity / ZAR / spaza company
→ 2 Touch + mobile UI
→ 3 Spaza vertical slice
→ 4 Save + idle catch-up
→ 5 Illustrated assets
→ 6 Depth + balance + SA events
→ 7 Android distribution
→ 8 Multi-business empire
```

**Why this order:** Brand and mobile unblock testing on target devices; vertical slice proves fun before heavy art spend; save/idle unlocks commercial session design; art and depth polish a working loop.

---

## Technical risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| Touch afterthought on mouse engine | Unplayable on Android | Milestone 2 before content freeze |
| No save | Players abandon; idle fantasy fails | Milestone 4 early after slice |
| Content sprawl (9 companies) | Dilutes spaza focus | Hide types; one start path |
| Procedural→sprite mismatch | Sorting/anchors wrong | Registry + fallback; test rotations |
| Economy still SaaS-shaped | Feels like office game | Rebuild funnel around foot traffic/stock |
| Upstream analytics / EvolC cruft | Noise, privacy | Strip in Milestone 1 |
| Large `config.js` / `simulation.js` | Merge conflicts, hard edits | Prefer additive company/rooms; split files later if needed |
| Pathfinding key uses 8-bit Y | Map height must stay ≤256 | Keep `MAP_H` ≤ 44 or fix key packing if map grows |
| AI CEO external API | Breaks offline / brand | Disable by default for Monetise |

---

## Testing plan (lightweight)

No automated suite today. Per milestone:

1. Static server smoke load.
2. Android Chrome DevTools remote: touch pan/zoom/build.
3. 10-minute playtest checklist (cash, hire, customer, day roll).
4. After save: reload integrity.
5. Balance sim for economy-affecting changes.

---

## Approval gate

**Stop here until product approval.** Next implementation should start at Milestone 1 unless stakeholders reorder (e.g. touch before rebrand).
