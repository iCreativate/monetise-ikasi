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

## Milestones: when the next level becomes available

A premises level needs a milestone of the business itself, never total revenue alone (`requires` on each level in `src/business-catalog.js`, checked by `checkRequirements` in `src/business-registry.js` with facts from `businessFacts(id)` in `src/empire.js`):

| Key | Meaning | Read from |
|---|---|---|
| `businessRevenue` | the business's own lifetime takings (rand) | `ledger.lifetime.revenueCents` |
| `customersServed` | customers served by this business | `ledger.lifetime.sales` |
| `daysTrading` | days closed with the business trading | `ledger.stats.daysClosed` |
| `profitableDays` | closed days with net profit above zero | `ledger.stats.profitableDays` |
| `staff` | people hired at this business | staff assigned to it |
| `fittings` | fittings it must own (for example a second fryer) | `entry.upgrades` |
| `recentProfit` | profitable on average over the last N closed days | `ledger.history[].netCents` |

The conditions configured now (revenue / customers / days trading / profitable days, then the extras):

| Business | Level | Cost | Requirements |
|---|---|---|---|
| Spaza | 2 Improved spaza | R5,000 | R5,000 / 80 / 7 / 3 |
| Spaza | 3 Mini supermarket | R20,000 | R15,000 / 250 / 20 / 10; 2 staff; storeroom racks; profit over the last 5 days |
| Spaza | 4 Mini supermarket | R15,000 | R35,000 / 600 / 35 / 20; 3 staff; profit over the last 5 days |
| Spaza | 5 Supermarket | R50,000 | R70,000 / 1,200 / 50 / 30; 3 staff; second fridge; profit over the last 7 days |
| Kota | 2 Food joint | R18,000 | R8,000 / 200 / 10 / 5; second fryer |
| Kota | 3 Mini restaurant | R45,000 | R30,000 / 700 / 25 / 15; 3 staff; till point and chip warmer; profit over the last 5 days |
| Kota | 4 Full restaurant | R90,000 | R80,000 / 1,800 / 45 / 28; 5 staff; dining area; profit over the last 7 days |
| Kota | 5 Franchise flagship | R180,000 | R200,000 / 4,000 / 70 / 45; 7 staff; host stand; profit over the last 7 days |
| Barber | 2 With reception | R15,000 | R8,000 / 150 / 14 / 7; 2 staff; second chair |
| Barber | 3 Barber lounge | R32,000 | R30,000 / 550 / 35 / 20; 3 staff; reception desk and premium clippers; profit over the last 5 days |
| Car wash (config only) | 2 Two-bay car wash | R12,000 | R12,000 / 150 / 14 / 7; 2 staff; second bay |
| Car wash (config only) | 3 Car wash and valet centre | R30,000 | R40,000 / 500 / 35 / 20; 4 staff; shade netting; profit over the last 5 days |
| Hair salon (config only) | 2 Salon with more stations | R12,000 | R10,000 / 80 / 14 / 7; 2 staff; second station |
| Hair salon (config only) | 3 Beauty salon | R30,000 | R40,000 / 300 / 35 / 20; 4 staff; product shelf; profit over the last 5 days |

The car wash and hair salon can't be bought yet, so their levels are data only and have no layout. Shisanyama isn't in the catalogue.

The new rules apply to the next level only. A level already bought is kept, and a level already reached (recorded as a milestone) stays available even if a condition later slips, for example after a loss-making week.

**Detection** (`src/milestones.js`, pure rules in `src/milestone-rules.js`): every 30 game-loop calls, and also while paused (so buying the last fitting is noticed at once), each open business is checked. When its next level is met for the first time, a milestone `{ businessId, level, day, notified }` is saved in `G.empire.milestones` and the notice is shown once:
- **BUILDING UPGRADE AVAILABLE!** (`src/ui/game-panels/milestone-ui.js`): the business, current → next stage, what was achieved, up to four real changes, the cost, and how much cash is still needed; **View upgrade** opens the growth plan, **Later** closes it;
- an **Upgrade ready** chip on the business card and in the Businesses list, and a badge over its plot on the map.

**Buying** (`confirmPremisesUpgrade` in `growth.js`, used by the growth plan and the business panel) always asks first, showing:
- the investment;
- the downtime: none when the layout stays the same, otherwise the builders' hours (`premisesDowntimeTicks`, the same `rebuildTicks` the map uses) with the business closed;
- fittings that unlock and are bought separately;
- the real changes and the change in running costs;
- what is kept (staff, stock, books);
- the estimate, labelled as an estimate.

Short of cash, it says how much more is needed and buys nothing. Upgrades are still instant apart from that rebuild. A rebuild in progress is saved (`buildTicksLeft`) and carries on after a reload.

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
| `getGrowth`, `businessFacts`, `premisesDowntimeTicks` | `src/empire.js` | the panel's data for an owned business, its milestone facts and rebuild time |
| `addMilestone`, `readyMilestone`, `normaliseMilestones` | `src/milestone-rules.js` | pure milestone records |
| `checkMilestones`, `tickMilestones`, `recordMilestone`, `upgradeReady` | `src/milestones.js` | detection, the once-only notice and the indicators |
| `confirmPremisesUpgrade` | `src/ui/game-panels/growth.js` | the confirmation before buying a level |

## Not yet (later phases)

- Hair salon and car wash will run on the service engine the barber uses (later phase).
- Shisanyama isn't in the catalogue yet.
- Franchise branches (a second copy of a business on a new plot, with its own books) come in the franchising phase.

## Verification

- `node tools/milestone-test.mjs` (11 tests): the business requirement keys, levels staying available once reached, records added once, older saves, and the car wash and salon config.
- `node tools/milestone-check.mjs [--shot out.png]` (headless Chrome) for the spaza, Kota and barber: locked before the milestone, reached on the closing day or the moment the fitting is bought or the person is hired, one notice, indicators, View upgrade, short of cash, the confirmation, the exact charge, real capacity changes, save and reload (milestone kept, no second notice, builders carry on), and an older save. The checks seed the ledger figures (takings, customers, days) close to each threshold rather than playing weeks of trading.

- `node tools/growth-test.mjs` (8 tests) covers items unlocking by level, ledgers holding every item, new dishes being ordered by appeal, the spaza and Kota previews, fittings, and the estimate.
- `node tools/growth-check.mjs [--shot out.png]` is a live headless-Chrome check. It covers:
  - spaza levels 1 → 3 and Kota stages 1 → 3 charging exactly their cost;
  - new products and dishes on sale, ordered and bought by customers;
  - workstation places and hires growing;
  - separate books and staff;
  - the Growth panel and its estimate;
  - save and reload;
  - no console errors.
