# Kota shop audit (phase 1)

Audit for the Kota progression request (19 December 2026), done before any Kota code change. Images were re-scanned from disk, measured, viewed, checked for registration, and run through the OCR brand sweep twice (`tools/asset-audit/ocr-scan.swift`, normal and `OCR_SCALE=2`). Suspected marks were then checked by eye on full-resolution crops. No original was modified.

## 1. Kota images found

All eight are in `monetise-ikasi-artwork/buildings/kota-shop/`. Each is a 2720×1530 RGBA PNG with a transparent background, in the same isometric art direction as the spaza set. Images 2–8 were added on 19 December and are untracked by git.

| # | File | What it shows | Pair | Brand check |
|---|---|---|---|---|
| 1 | `1. Kota Shop 1.png` | Small corrugated-iron "Mama's Kota House", serving hatch with bars, benches, menu board, gas bottles, wash-up outbuilding | Registered with 2 (outbuilding diff 0.001) | Clean (fictional name, generic menu words) |
| 2 | `2. Kota Shop 2.png` | Same building with the front opened: counter, stools, fryers, prep bench, hot display, drinks fridge, lit menu board | Registered with 1 | **Blocked:** the menu board shows a cola bottle with a red label and white script (Coca-Cola trade dress); red bottles and cans in the fridge |
| 3 | `3. Kota Food Joint.png` | Rebuilt joint "Mama's Kota House & Restaurant": dark metal roof, solar panels, glass front, pergola, outside tables, rebuilt outbuilding | Registered with 4 | Clean |
| 4 | `4. Kots Food Joint.png` | Cut-away of 3: counter, kitchen (fryers, extractor, fridge), booths and small tables inside | Registered with 3 | Clean |
| 5 | `5. Kota Restaurant.png` | Larger restaurant, partial cut-away (order counter and kitchen), patio, umbrella, delivery motorbikes | Registered with 6 | **Suspect:** red drinks cooler with a white script header (illegible, but reads as Coca-Cola cooler trade dress) |
| 6 | `6. Kota Restaurant.png` | Full cut-away of 5: dining room with booths and tables, order counter, kitchen with fryers and extractors | Registered with 5 | **Suspect:** same red cooler |
| 7 | `7. Restaurant.png` | Large restaurant exterior: two wings, pergolas, patio, solar roof, drive-through lane, delivery bay | Registered with 8 | Clean (no interior visible) |
| 8 | `8. Restaurant.png` | Cut-away of 7: double-height dining room with stairs, long order counter, large kitchen | Registered with 7 | **Suspect:** same red cooler |

Also present, already catalogued: `construction/`, `damaged/` and `night/` states of the old Kota building, and `assets/world/buildings/kota_shop.png` (the current map sprite, exported from `1. Kota Shop 1.png`).

**Not found anywhere in the project:** a franchise-ready variant or branch variations (item 5 of the request). The only restaurant pictures are 5–8.

### Proposed stage mapping (by filename)

| Stage | Exterior / closed | Open / interior |
|---|---|---|
| 1 Normal Kota shop | 1 | 2 (blocked: stage 1 would show image 1 in both states) |
| 2 Kota food joint | 3 | 4 |
| 3 Mini Kota restaurant | 5 (suspect) | 6 (suspect) |
| 4 Full Kota restaurant | 7 | 8 (suspect) |
| 5 Franchise | No art: branches would reuse the stage 4 pair | |

Each stage's footprint is larger than the previous one, so each stage needs its own floor registration, as the spaza level 1 scene has (`src/scene-config.js`).

## 2. Spaza system (the reference)

| Step | Where it lives | Reusable for Kota? |
|---|---|---|
| Find and buy | Businesses panel, opportunity sheet, `buyBusiness` (`src/ownership.js`), plot price in `world-config.js` | Yes, unchanged (Kota is in the catalogue with plot `plot_kota`, R6,000) |
| Setup checklist | `setupSteps` (equipment, minimum stock, one person per staff role) | Yes |
| Equipment | Catalogue `equipment[]`, `buyEquipment` | Yes; needs per-stage equipment (`requiredStage`) and effects |
| Stock | `src/inventory.js` ledger: products with shelf and storeroom | **No:** Kota sells made-to-order food from ingredients (recipes); the ledger has no ingredients |
| Staff | `hireStaff`, one role per business, one character per person | Partly (see section 4) |
| Open and close | `openBusiness`, `closeBusiness`, status model | Yes |
| Customers | `customer.js` basket rules; `visitor.js` walk-in browse, then counter, then pay | **No:** Kota needs order, wait, collect, then pay (and dine-in later) |
| Money and costs | Ledger accounts, `closeBusinessDay`, `calculateDailyCosts` | Yes, per business |
| Premises levels | `premises[]`, `applyPremises`, `upgradePremises`, `rebuildRoom`, scenes | Yes, built for this |
| Performance | Dashboard (today, yesterday, figures) | Yes, per business |
| Save | `G.empire` (multi-business already), `G.business` (one ledger) | Ledger must become per business |

## 3. Missing systems (the real blockers)

1. **Only one business runs at a time.** `G.business` holds a single ledger (40 uses in `business.js`, plus `save.js`, `progress.js` and idle income). The simulation spawns customers for one room type (`'shopfront'` hard-coded in `simulation.js`, `visitor.js` and `economy.js`). The catalogue already lists `multi_business` as missing. Kota cannot run beside the spaza until this changes.
   *Smallest change:* one ledger per owned business (`G.ledgers[id]`, with `G.business` kept as the spaza's for existing code paths during the move). Each open business spawns customers into its own premises room. The day close runs per business. Save version 6 moves the existing ledger under `spaza_shop`.
2. **Food model.** This means ingredients, recipes, an order queue, preparation time per cook and per fryer slot, and collection. The catalogue already has a menu with recipes and ingredient costs, so the logic is new code but the data exists.
3. **Counter-only service.** This is the same mechanic as spaza levels 1–2 (stage 3 of the spaza work, not done yet). Building it once serves both businesses.
4. **Dine-in.** This needs seats as tiles, seat reservation, an eating time and leaving. Visitors have no sitting frames.
5. **Branches.** No multi-branch code exists. A branch is a second instance of a business on another plot, with its own ledger, staff and status. This builds directly on item 1.

## 4. Characters

| Role in the request | Art available |
|---|---|
| Kota cook | `emp_kota_cook`: walk, idle and work animations. **The only animated Kota employee.** |
| Second cook / prep assistant | `emp_static_kota_cook`, `emp_kota_cook_2`: single static poses, no walk |
| Cashier, serving staff, kitchen supervisor | None for Kota. Other animated employees (barber, stylist, car wash attendant) belong to future businesses and wear their uniforms |
| Customers | Six Kota customers are configured, all with walk cycles. Three static "holding a kota" poses exist |

The project rule is that one character plays one person and everyone who moves needs walk art. So with today's art, the Kota business can have one moving cook. The two static cooks could stand at fixed stations but cannot walk. A cashier, server or supervisor would need new character art.

## 5. Owner decisions (19 December 2026)

- **Brands:** image 2 is blocked. The illegible red coolers in 5, 6 and 8 are acceptable, so stage 1 shows image 1 in every state and stages 2–4 use their pairs.
- **Staff:** the animated cook walks. The two static cooks work at fixed stations (prep and till) without walking. Cashier, server and supervisor wait for new character art.
- **Dine-in:** self-service. Customers collect at the counter, then stand at a reserved table for an eating time before leaving.
- **Branches:** new plots on the township map, each with its own building, customers and staff.
- **Order:** multi-business first, then window service for both shops, then the Kota phases, reporting after each.

## 6. Balance context

Kota unlock (catalogue): R25,000 total takings, player level 5, owns the spaza. The spaza's premises levels need R8,000, R25,000, R50,000 and R100,000 in takings. Kota catalogue figures: menu R14–R55, ingredients R0.80–R9.50 per unit, equipment R9,800 in total, cook R130 a day, rent R30 and utilities R35 a day.

## 7. Progress

- **Phase 2, business foundation (stage 1, counter takeaway): done.** More than one business runs at once (`G.ledgers`, staff `businessId`, per-business costs and customers, save version 6). The Kota can be bought, equipped, stocked, staffed and opened; customers order at the hatch, the cook prepares orders from ingredients and customers pay on collection. Image 1 is the stage 1 picture. Details and limits: `docs/KOTA_BUSINESS.md`.
- The hatch service built here is Kota-specific; window service for the spaza (spaza levels 1–2) is still to do.
- **Kota cast (19 December 2026, evening):** seven new character sheets give 56 static figures for stages 2–5 (staff for the food joint, mini restaurant, full restaurant and franchise; customers for the food joint, mini restaurant and full restaurant, plus two on the franchise sheet). Cut, registered and checked in the game's character system; none can walk, work or sit. See `docs/KOTA_CAST.md`. Section 4's character table is superseded for stages 2–5.
- **Stage 2, food joint: done.** Premises level 2 (R18,000 after R60,000 takings) renovates the Kota into image 3 / image 4 (layout `kota_2`). Four new roles from the cast work at fixed stations; static food-joint customers appear at the counter or the window beside the walking ones. Details: `docs/KOTA_BUSINESS.md`.
- **Stage 3, mini restaurant: done.** Premises level 3 (R45,000 after R150,000 takings) renovates the Kota into image 5 / image 6 (layout `kota_3`, 10 × 10). Four new cast roles (head cook, server with 10% dine-in tip, counter cashier, pass assistant), the self-service dining tables upgrade, and eight mini-restaurant static customers.
- **Stage 4, full restaurant: done.** Premises level 4 (R90,000 after R350,000 takings) renovates the Kota into image 7 / image 8 (layout `kota_4`, 10 × 10). Four new cast roles (restaurant manager, senior chef, host, senior server), the host stand & POS upgrade, and eight full-restaurant static customers.
- **Stage 5, franchise flagship: done.** Premises level 5 (R180,000 after R750,000 takings) upgrades the flagship to franchise operations (5× traffic, 60% static share), adding three cast roles (branch manager, franchise chef, delivery rider), the delivery scooters & dispatch upgrade, and the two franchise customers. All 56 Kota cast figures are now integrated. Multi-branch expansion onto new plots remains a future world-map milestone.
