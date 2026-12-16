# Monetise iKasi — Replacement Plan

How to turn the AI office simulator into a township business / spaza tycoon **without rebuilding working systems**.

**Principles**
1. Keep the engine (canvas, iso camera, grid, pathfinding, tick loop).
2. Prefer **content + config + skin** changes over architecture rewrites.
3. Extend retail-adjacent systems (`shopfront`, visitors, physical growth) rather than inventing parallel engines.
4. Do not delete upstream code until Monetise replacements are proven; retire by config flags / company identity.
5. Preserve MIT licence and TeamDay copyright notice.

---

## 1. Identity mapping (office → iKasi)

| Current concept | Monetise iKasi concept |
|-----------------|------------------------|
| Company type picker (9 startups) | Single start: **Township Spaza Shop** (later unlock other businesses) |
| Lobby | Stoep / entrance / customer entry |
| Corridors | Paths, aisles, yard walkways |
| Offices (SEO, Engineering…) | Shop zones: counter, shelves, cold room, storeroom, braai stand, airtime kiosk, etc. |
| Projects (client deliverables) | Orders, restocks, services, deliveries, side hustles |
| Agents (specialists) | Staff: cashier, packer, security, runner, cook, etc. |
| Visitors / customers | Community customers (cash, account, grant day rush) |
| Marketing budget | Flyers, WhatsApp broadcasts, loyalty, taxi ads |
| Data Lab / analytics | “Books” / till records / progressive business literacy |
| VC / equity events | Mashonisa, stokvel, microfinance, family investment |
| USD ($) | **ZAR (R)** |
| Win: $1M revenue | Tuned empire milestones (rand-denominated) |

---

## 2. What to keep unchanged

| System | Why |
|--------|-----|
| `engine.js` iso math & camera | Correct, battle-tested |
| `pathfinding.js` | Works for any room layout |
| `map.js` tile/corridor/door rules | Generic building grammar |
| `rotation.js` | Placement UX |
| Simulation tick order | Construction → agents → projects → visitors → day cycle |
| Agent/Visitor movement FSMs | Behaviour is theme-agnostic |
| Loan / bankruptcy / speed controls | Core tycoon tension |
| PWA shell | Needed for Android install path |
| Procedural SFX plumbing | Cheap audio feedback |

---

## 3. What to modify (extend, don’t rewrite)

### 3.1 Floor plans → township plots
- Replace office L/H/T plans with **erf / yard / container-shop** start regions.
- Expansions: neighbour stoep, backyard, street frontage, second container.
- Keep `purchaseExpansion` + floor mask API.

### 3.2 Room catalog → spaza modules
- Add room defs in `config.js` (and later art hooks): Counter, Shelves, Fridge, Stockroom, Airtime Corner, Food Prep, Security Gate, etc.
- Retire visibility of SaaS rooms via company `available` / unlock tree — **do not delete** office defs until unused.

### 3.3 Economy → township demand
- Keep `calculateDailyCosts` structure; change cost labels and magnitudes to ZAR.
- Rework `calculateFunnel` into **foot traffic + stock availability + pricing + reputation** (map existing “organic visitors / close rate” knobs).
- Amplify walk-in / customer path already used by `fashion_retail`.
- Projects become **operational tasks** (restock cool drink, pay electricity, fulfill bulk order) with positive or negative cash like current cost/revenue templates.

### 3.4 Progression → hustle tree
- Replace digital_agency-style trees with: Spaza basics → fridge power → supplier accounts → second till → diversify (car wash, salon chair, tavern licence fantasy later).
- Keep `progression.js` check/progress function pattern.

### 3.5 Events pack
- Keep modal + buff infrastructure in `events.js`.
- Swap event definitions: load shedding, grant day boom, shoplifting, supplier strike, community event, municipal fine, WhatsApp viral day.

### 3.6 UI chrome
- Rebrand HUD (“Monetise iKasi”), currency formatting, mission copy.
- Collapse desktop side panel into mobile sheets/bottom nav.
- Keep toast + modal patterns.

---

## 4. What to replace (content / presentation)

| Replace | With | Approach |
|---------|------|----------|
| Office furniture drawings | Illustrated 2D props | Asset pipeline (see ASSET_INTEGRATION_PLAN) |
| Stick-figure agents | Township character sprites | Draw sprites in `renderer/agents.js` when asset present; fallback procedural |
| Office BGM / TeamDay branding | iKasi identity + SA audio when ready | Swap files + strings |
| 9 company types as default UX | Spaza-first onboarding | Skip or hide picker; hard-start `ikasi_spaza` type |
| Upstream analytics scripts | Monetise analytics (or none) | Edit `index.html` only on fork |

---

## 5. What must be built (new)

| Capability | Why existing code is insufficient |
|------------|-----------------------------------|
| **Touch controls** | Engine listens only to mouse; Android priority |
| **Save / load + offline catch-up** | No game persistence; idle income while away needs it |
| **Inventory / stock layer** (recommended) | Shopfront exists, but no SKU stock depth — extend visitor purchase outcomes |
| **Mobile HUD layout** | Minimal responsive CSS today |
| **Illustrated art integration layer** | Renderer assumes procedural primitives only |
| **ZAR / i18n formatting helpers** | Hardcoded `$` and US copy |
| **Landscape mobile UX** | No orientation guidance |

Optional later (not required for Phase 1 vertical slice): multi-business empire map, multiplayer, native Android wrapper (Capacitor/TWA).

---

## 6. Transformation strategy (phased, low risk)

### Phase A — Skin & identity (safe)
- Rebrand strings, mission, HUD, manifest, colours.
- Add `ikasi_spaza` company type cloning `fashion_retail` bonuses.
- Format money as R.
- Disable/hide non-spaza company cards.

### Phase B — Mobile foundation
- Pointer events: pan, pinch-zoom, tap select/place.
- Bottom sheet build/hire.
- Landscape prompt.

### Phase C — Spaza vertical slice
- New floor plan + 3–5 rooms + 2–3 staff roles.
- Customer walk-ins as primary revenue; projects as restock/ops.
- Tuned day costs (rent, electricity stub, wages).

### Phase D — Persistence & idle
- Serialize `G` + map + rooms to `localStorage` (then optional cloud).
- On load: simulate offline elapsed time with capped catch-up.

### Phase E — Art & polish
- Swap floors, buildings, characters to illustrated assets.
- Township event pack + audio.
- Balance via `tools/balance-sim.js` (update inline constants).

### Phase F — Empire expansion
- Unlock second businesses using existing diversification / expansion systems.
- Keep one simulation engine.

---

## 7. Explicit non-goals (for now)

- Do **not** replace Canvas with Unity/Godot/Phaser.
- Do **not** rewrite pathfinding or tile map.
- Do **not** delete MIT licence or TeamDay copyright.
- Do **not** generate placeholder artwork.
- Do **not** push changes to upstream `TeamDay-AI/business-tycoon`.

---

## 8. Decision summary

| Question | Answer |
|----------|--------|
| Rebuild engine? | **No** |
| Can retail systems carry a spaza? | **Yes** — extend `fashion_retail` / shopfront / visitors |
| Biggest gaps? | Touch, save/idle, art, SA economy content |
| Highest leverage first change? | Spaza company identity + ZAR + touch + save |

See `TECHNICAL_ROADMAP.md` for sequenced implementation after approval.
