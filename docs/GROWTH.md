# Business growth

How owned businesses grow (phase 1 of the business growth and expansion work). Every change below is operational. A level adds customers, room, stock space, items on sale, workstation places and jobs, and it also raises running costs. Nothing multiplies income directly.

## What grows a business

| Lever | Where it is set | What it changes in play |
|---|---|---|
| Premises level | `premises[]` in `src/business-catalog.js` | customer target (`trafficMult`), shoppers inside / on the map, shelf and storeroom space, layout (window → walk-in → market; Kota hatch → takeaway → dine-in), workstation places (`byLevel`), jobs (`minLevel` roles), running cost (`upkeepPerDay`) |
| Items by level | `minLevel` on products (spaza), menu items and ingredients (Kota, barber services and supplies) | what is stocked, ordered, cooked or performed, and bought |
| Fittings | `upgrades[]` and `equipment[]` | workstation places (`workstations[].from`), jobs that need them (`employees[].needs`), demand and capacity effects, running cost |
| Staff | `employees[]`, `docs/WORKFORCE.md` | who serves, cooks and restocks; wages |
| Automation | `docs/AUTOMATION.md` | keeps jobs filled and stock topped up within limits |

`applyPremises` (`src/business-registry.js`) leaves out items above the current level. The full lists stay in `allProducts` / `allMenu` / `allIngredients`, so every ledger keeps an entry for every item. Unlocking an item therefore needs no save migration, and an old save loads with the new items empty.

## Spaza Shop

1. Small spaza and 2. improved spaza: window service. Level 2 adds maize meal and pilchards, plus more shelf and storeroom space.
2. Mini supermarket (levels 3 and 4): walk-in shop with aisles. It adds toiletries and nappies, a third place behind the counter, the stock assistant role (with storeroom racks), and more shoppers inside at level 4.
3. Supermarket (level 5): an 8×7 market with fresh vegetables and frozen chicken, a second till, a fourth place behind the counter, and 12 shoppers inside.

See `docs/SPAZA_PREMISES.md`.

## Kota

The five stages are Kota shop, food joint, mini restaurant, full restaurant and franchise flagship. Each one adds kitchen and serving workstations, new jobs (cashier, server, host, manager, delivery), customers, seating (dine-in from stage 3) and new dishes (`docs/KOTA_BUSINESS.md`).

Franchise branches as separate businesses are a later phase. Stage 5 is still the one flagship building.

## Barber shop

Three stages: barber shop, barber shop with reception, barber lounge. Each adds a chair (two at the lounge), and the levels add the reception desk and receptionist, the senior barber, and new services (hot towel shave at level 2; fade with design and colour and fade at level 3), each needing its own fitting and supplies (`docs/BARBER_BUSINESS.md`).

## Growth panel

Business panel → **Growth plan** (`src/ui/game-panels/growth.js`, data from `getGrowth(id)` in `src/empire.js`):
- **Now:**
  - the current level and stage;
  - the average revenue, profit, sales and lost customers over the last 7 closed days;
  - the team and workstation use.
- **Premises levels:** each level with its state (done / current / next / later). The next and later levels show:
  - the investment;
  - the real changes from today (`growthPreview`): customer target, shoppers inside, customers on the way, shelf and storeroom space, workstation places, new items, new jobs, and the change in running cost.
- **The next level** also shows:
  - its requirements, or the Upgrade button (with a confirmation that states the cost and the change in running cost);
  - an **estimate** (`growthEstimate`): recent gross profit scaled by the customer target, less the extra running cost, with a payback time. It needs 3 closed days. It is labelled as an estimate because it depends on staff, stock and prices, and it doesn't count new wages.
- **Fittings:** each one with its cost, the workstation places and jobs it adds, its running cost, and its state (owned, buy, or why it is locked).

## Code

| Function | File | Role |
|---|---|---|
| `unlockedAt`, `applyPremises` | `src/business-registry.js` | items and capacity at a level |
| `levelFacts`, `growthPreview`, `fittingFacts`, `growthEstimate` | `src/business-registry.js` | pure preview and estimate |
| `getGrowth` | `src/empire.js` | the panel's data for an owned business |

## Not yet (later phases)

- Hair salon and car wash will run on the service engine the barber uses (later phase).
- Shisanyama isn't in the catalogue yet.
- Franchise branches (a second copy of a business on a new plot, with its own books) come in the franchising phase.

## Verification

- `node tools/growth-test.mjs` (8 tests) covers items unlocking by level, ledgers holding every item, new dishes being ordered by appeal, the spaza and Kota previews, fittings, and the estimate.
- `node tools/growth-check.mjs [--shot out.png]` is a live headless-Chrome check. It covers:
  - spaza levels 1 → 3 and Kota stages 1 → 3 charging exactly their cost;
  - new products and dishes on sale, ordered and bought by customers;
  - workstation places and hires growing;
  - separate books and staff;
  - the Growth panel and its estimate;
  - save and reload;
  - no console errors.
