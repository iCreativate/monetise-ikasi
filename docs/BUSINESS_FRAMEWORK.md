# Business expansion framework

How Monetise iKasi describes, sells, sets up, opens, owns and upgrades township businesses. The spaza shop is the only playable business; the kota takeaway, barber shop, car wash and hair salon are **configuration only** and cannot be bought yet.

## New game and the business lifecycle

A new game starts with `NEW_GAME.startCash` (R5,000, `src/new-game-config.js`) and **nothing else**: no business, plot, stock, equipment or staff. Nothing earns until the player buys a business, sets it up and opens it.

| Status | Meaning | How it changes |
|--------|---------|----------------|
| Available | For sale in the marketplace (or locked / coming soon) | Buy it: the premises (plot `price`) are paid, the player is registered as owner, the plot becomes owned and an empty ledger is created |
| Purchased | Bought, no setup step done | Do any setup step |
| Under setup | Some steps done | Finish every step |
| Ready to open | Every step done: each item of `equipment` bought, stock at cost ≥ `setup.minStockValue`, one person in each staff role | Press **Open for trade** |
| Operational | Customers arrive and buy; idle income runs while away | **Close temporarily** |
| Temporarily closed | No customers, no sales, no idle income; wages and rent still run | **Reopen** |

Purchased / under setup / ready to open are derived from the setup steps (`businessStatus`); the record stores only `setup`, `operational` or `closed`. Once opened, a business stays operational or closed whatever its stock. Every check runs before money moves, so cash cannot go below zero through a purchase; a failed check reports the reason (`cant_afford` includes the shortfall). A food business's premises are placed before it is paid for; if the site is blocked the purchase is undone and reported as `premises_blocked`. A business cannot be bought twice.

Before a business opens:
- no customers spawn and nothing sells (`isBusinessOperational()` gates arrivals, checkout, idle trading and stock warnings);
- room rent is charged only once a business is owned; wages are charged from the day staff are hired;
- the office systems (client projects, office events, walk-ins) stay off for the whole township run (`G.businessRun`).

Every purchase (premises, equipment, upgrade, land) and every hire, opening and closing is written to `G.empire.log` (last 100). Stock orders and sales are in the business ledger.

## Layers

| Layer | File | What it holds |
|-------|------|---------------|
| Catalogue (config) | `src/business-catalog.js` | One entry per business in the approved order: model, location, unlock rules, operating costs, products or services, stock, equipment, staff, customer types, upgrade path, asset references, missing systems |
| Playable definition (config) | `src/business-config.js` | `SPAZA_BUSINESS`: the full definition the live engine runs (products, prices, capacities, customers, restocking, copy). The catalogue points to it with `playableDef` instead of repeating it |
| Land (config) | `src/world-config.js` | Plots, their size, unlock condition and `price` |
| Registry (pure rules) | `src/business-registry.js` | Lookups, `applyUpgrades`, `upgradeCheck`, `checkRequirements`, `opportunityState`, `purchasePrice`, `startupCost`, `businessPurchaseCheck`, `setupSteps`, `businessStatus`, `equipmentCheck`, `plotPurchaseCheck`, `hiringSlots`, `staffRoles`, `equipmentCost`, `plannedRunningCost`. No `G`, DOM or randomness; tested in Node |
| Ownership (game state) | `src/empire.js` | `G.empire` (records and transaction log), `resolveBusinessDef`, `getBusinessStatus`, `getSetup`, `getPortfolio`, `buyUpgrade`, `buyPlot`, `getOpportunities`, `getHiringStatus`, `empireUpkeepPerDay` |
| Player actions | `src/ownership.js` | `buyBusiness`, `buyEquipment`, `hireStaff`, `openBusiness`, `closeBusiness` and their checks |
| New game | `src/new-game-config.js` | `NEW_GAME.startCash` |
| UI | `src/ui/game-panels/{businesses,business,opportunity,build,employees}.js` | Getting-started guide, portfolio and marketplace; one business (setup checklist, trading, close and reopen, figures); purchase sheet; upgrades and plots; hiring |

The core economy is shared, not copied: the ledger (`inventory.js`), customers (`customer.js`), day cycle and costs (`business.js`, `economy.js`), saving and idle income (`save.js`, `offline.js`) all take a business definition. `getBusinessDef()` returns the definition with the premises level and then the owned upgrades applied (`resolveBusinessDef`), so every system sees the same capacities and demand.

## Catalogue fields

| Field | Meaning |
|-------|---------|
| `id`, `order` | Business id (same key as `BUSINESS_CAST` in `character-config.js`) and position in the approved order |
| `status` | `playable` (a definition exists and runs) or `planned` (configuration only) |
| `model` | `retail` (buys and resells stock; supported), `food` (cooks orders from ingredients; not built), `service` (sells chair or bay time, uses consumables; not built) |
| `playableDef` | `BUSINESSES` key for a playable business, else `null` |
| `location.plotId` | Plot in `TOWNSHIP_WORLD.plots`; each business has its own |
| `unlock` | `totalRevenue`, `level` (player level) and `owns` (business ids) |
| `operating.utilitiesPerDay` | Electricity, water and gas; wages come from the staff |
| `operating.rentPerDay` | Rent shown in the marketplace (for the spaza the charged rent is its rooms' cost in `economy.js`) |
| `setup.minStockValue` | Stock (rands at cost) needed before the business can open |
| `estimates` | `customersPerDay` and `revenuePerDay` as `[min, max]`: planning ranges for a stocked, staffed business |
| `products` (food) | `price`, `prepSeconds`, `recipe` (ingredient id → units) |
| `services` (service) | `price`, `minutes`, `consumables` (id → units) |
| `ingredients` / `consumables` | Stock requirements: `unitCost`, `storeCap`, `perishableDays` |
| `equipment` | Fit-out items and cost, bought one by one during setup. Purchase price (the plot `price`) + equipment + `setup.minStockValue` is the cost to open |
| `employees` | `role`, `title`, exact `characterId` (or a `cast` in the business definition's `staff[role]`), `wagePerDay`, `slots`, note; optional `minLevel` (premises level the role opens at; setup asks only for level 1 roles) and `needs` (equipment or upgrade ids that must be owned to hire, and to work) |
| `customers` | `cast` (`BUSINESS_CAST` key) and `types` with exact walking `characterId`, `profile`, `weight`, `budget`, `likes` |
| `upgrades` | `id`, `title`, `cost`, `requires`, optional `minLevel` (refused as `premises_level` below it), `text`, `effects` |
| `assets` | `building` (`sprite` = `township.json` key, `status` ready / blocked / missing, `note`), `icon` path, other art with status |
| `missingSystems` | Keys of `MISSING_SYSTEM_TEXT`: what must exist before the business can be playable |

Prices are Rand balancing defaults, not real supplier prices. The spaza's products, staff and customers stay in `SPAZA_BUSINESS`.

## The five businesses

| # | Business | Status | Plot | Unlock | Price (premises) | Equipment | Min. stock | Cost to open | Est. takings / day | Waiting for |
|---|----------|--------|------|--------|------------------|-----------|------------|--------------|--------------------|-------------|
| 1 | Spaza Shop | **Playable** | `lot_spaza` | — | R1,200 | R1,000 | R500 | R2,700 | R250–R450 | — |
| 2 | Kota Takeaway | **Playable** (stage 1, counter takeaway) | `plot_kota` | R25,000 revenue, level 5, owns spaza | R6,000 | R9,800 | R600 | R16,400 | R500–R1,000 | stages 2–5 (`docs/KOTA_BUSINESS.md`) |
| 3 | Barber Shop | Playable (`docs/BARBER_BUSINESS.md`) | `plot_barber` | R75,000, level 7, owns kota | R6,000 | R8,700 | R200 | R14,900 | R250–R650 | — (procedural interior until barber interior art is supplied; customers stand at the chair, no seated animation) |
| 4 | Car Wash | Coming soon | `plot_east` | R150,000, level 9, owns barber | R5,000 | R18,500 | R400 | R23,900 | R500–R1,300 | service queue, vehicles, more than one business, clean building art |
| 5 | Hair Salon | Coming soon | `plot_corner` | R250,000, level 10, owns car wash | R3,000 | R12,500 | R400 | R15,900 | R500–R1,400 | service queue, more than one business, clean building art, seated animation |

With R5,000 the spaza is the only business a new player can buy and open (R2,700, leaving R2,300 for wages, rent and restocking); the others are locked and not yet playable.

Each business requires the one before it, which enforces the approved order.

## What works now and what is configuration only

| Feature | State |
|---------|-------|
| New game | **Works.** R5,000, no business, staff, stock or income |
| Business marketplace | **Works.** All five businesses with price, equipment, minimum stock, cost to open, rent, wages, utilities, estimated customers and takings, unlock requirements and availability |
| Purchase | **Works** for the spaza: confirm, funds check, payment, ownership, transaction log, save. Shortfall explained; no duplicates; never negative |
| Setup and opening | **Works.** Equipment, opening stock and hiring the assistant; Open, Close temporarily, Reopen |
| Portfolio | **Works.** Status, purchase cost, amount invested, value, takings, cost of goods, running costs (by line), stock bought, net profit, employees and upgrades per owned business |
| Business ownership | **Works.** `G.empire.businesses` records status, purchase day, opening day, premises level, equipment, upgrades and costs; saved and migrated |
| Location | **Works.** Every business has its own plot; "View site" moves the camera there |
| Operating expenses | **Works** for the spaza and the Kota: wages, rent, utilities and upkeep charged once a day per owned business and booked to its own ledger line by line, with a 30-day history and dashboard (`src/finance.js`, `docs/FINANCE.md`). Shown for future businesses |
| Revenue, inventory, customer demand, performance | **Work** for the spaza through the shared ledger and dashboard. Future businesses carry prices, stock and customer types only |
| Employees | Hiring the spaza assistant **works** (setup checklist or Employees panel). A second person needs new character art (see below) |
| Upgrades | **Work** for the spaza: storeroom racks (R1,500, storeroom +50%) and second drinks fridge (R2,200 after the racks: cold drink and water shelves ×2, their demand ×1.2, electricity R8 a day). Future upgrades are configuration only |
| Premises levels | **Work** for the spaza: five levels from small spaza (window service, 3×2 kiosk) to supermarket (8×7). Each costs cash, needs total takings and changes shelf space, traffic, customers inside and running costs; the room is rebuilt with builders. Level 1 is drawn from the cut-away art. See `docs/SPAZA_PREMISES.md` |
| Unlock requirements | **Work.** Revenue, level and previous-business progress is tracked live for every business |
| Business opportunities | **Work.** Businesses panel lists all five in order; Details opens the opportunity sheet |
| Purchasing commercial plots | Rule and purchase code **work** (`buyPlot`), but a plot goes on sale only when its planned business can be opened, so nothing is for sale. The Build panel shows the price and "Not for sale yet" |
| Opening a second business | **Works** for the Kota: its ledger lives in `G.ledgers.kota_takeaway`, its staff carry `businessId`, its customers spawn at its own premises, and each business pays its own room rent, wages and upkeep. The spaza keeps `G.business`. See `docs/KOTA_BUSINESS.md` |

### Why no one can be hired

Every person in the game is a different character, and one character never plays two people. The spaza's only staff role, shop assistant (`emp_shop_assistant`, Thandi), is hired during setup; after that it is full. A second position needs a second staff character with walk, idle and work art; none exists for the spaza. `hiringSlots` reports `full`, `character_in_use` or `not_playable` accordingly, plus `premises_level` for a role above the current premises level and `needs_equipment` (with the missing ids) for a role whose `needs` are not owned. A role with a `cast` hires the first cast member not already working, so the Kota food joint's four static-pose roles can be filled without walk art: they are posted at a fixed station (`stations` in the interior theme). Those with a walk cycle walk in from the pavement to the door first. The future businesses each have one animated employee; their second-cook, second-barber and similar positions need new art.

### Upgrade effects

Effects the engine applies (`SUPPORTED_UPGRADE_EFFECTS`): `storeCapMult` (all products), `shelfCapMult` and `demandMult` (per product; demand is capped at 1), `upkeepPerDay`, and for food businesses `prepSlots` (orders per cook) and `demandMult` (scales the customers' liking for a menu item, for walking and static customers). An upgrade with only `upkeepPerDay` can still matter: the Kota's till and chip warmer are what the cashier and kitchen assistant `need`. Other keys in future upgrades (`serviceSlots`, `patienceMult`, `retailCorner`) are design notes for systems that do not exist yet; an upgrade with any of them is refused as `not_supported`. Upgrades do not change the building picture: spaza level 2–4 art carries third-party marks (`docs/TRADEMARK_REPLACEMENTS.md`).

## Asset references

All ids are exact keys from the library; nothing is renamed, merged or replaced.

| Business | Building (`township.json`) | Staff character | Customer characters (walking) |
|----------|---------------------------|-----------------|-------------------------------|
| Spaza | `spaza_l1` ready | `emp_shop_assistant` | `SPAZA_BUSINESS.customers.roster` |
| Kota | `kota_shop` ready | `emp_kota_cook` | `cus_schoolgirl`, `cus_construction_worker`, `cus_courier`, `cus_khaki_hat_floral`, `cus_mother_child`, `cus_varsity_bucket_hat` |
| Barber | `barber_shop` ready | `emp_barber` | `cus_khaki_hat_floral`, `cus_construction_worker`, `cus_courier`, `cus_varsity_bucket_hat` |
| Car wash | **blocked** (branded water tank in every state) | `emp_car_wash_attendant` | `cus_businesswoman`, `cus_courier`, `cus_khaki_hat_floral` |
| Hair salon | **blocked** (branded satellite dish) | `emp_hair_stylist` | `cus_businesswoman`, `cus_gogo_brown_shawl` |

Static-pose characters (`emp_static_*`, `emp_kota_cook_2`, `cus_static_*`) are named in notes only; they cannot walk. Missing for every future business: interior props, product or service pictures; also vehicles for the car wash. A blocked or missing building has `sprite: null`, so no code can try to load it. The UI shows the building preview only when its status is `ready`, and the icon otherwise.

`tools/business-catalog-test.mjs` checks every claim against the files: character ids exist in `characters.json` with walk and idle states and match `BUSINESS_CAST`, ready buildings exist in `township.json` with their full and small images on disk, icon files exist.

## Adding or enabling a business

1. Fill the catalogue entry (or adjust it) and its plot in `world-config.js`.
2. To make it playable: write a full definition in `business-config.js`, add it to `BUSINESSES`, set `status: 'playable'` and `playableDef`, and build what `missingSystems` lists (for a second business, at least running more than one ledger).
3. Run `node tools/business-catalog-test.mjs` and `node tools/save-test.mjs`.
4. Any new lasting state goes into `G.empire` or the ledger, with a save migration (`docs/SAVE_SYSTEM.md`).

## Tests

`node tools/ownership-test.mjs` (18 tests): new-game cash and no owned plot; the spaza is affordable to buy, equip and stock with a buffer for wages; every business has a price, equipment, stock minimum, rent and estimates; purchase price; marketplace states; successful, unaffordable, duplicate, locked and not-playable purchases; cash never negative; setup steps; status from purchased to ready to open; opened businesses stay operational or closed; equipment checks; premises levels (window service at 1–2, walk-in from 3, every layout and theme exists), effects replace and never shrink, and upgrade checks.

`node tools/business-catalog-test.mjs` (15 tests):

- approved order;
- only the spaza is playable;
- each business requires the previous one;
- plots;
- each future business has its own offers, staff, customers, costs and upgrades;
- every item sells above its stock cost;
- upgrade paths;
- character and art claims;
- upgrade resolution leaves the base definition unchanged;
- upgrade checks;
- requirement progress;
- future businesses never become "ready";
- no plot can be bought while its business is configuration only;
- hiring rules.
