# Business expansion framework

How Monetise iKasi describes, unlocks, owns and upgrades township businesses. The spaza shop is the only playable business; the kota takeaway, barber shop, car wash and hair salon are **configuration only** and cannot be opened.

## Layers

| Layer | File | What it holds |
|-------|------|---------------|
| Catalogue (config) | `src/business-catalog.js` | One entry per business in the approved order: model, location, unlock rules, operating costs, products or services, stock, equipment, staff, customer types, upgrade path, asset references, missing systems |
| Playable definition (config) | `src/business-config.js` | `SPAZA_BUSINESS`: the full definition the live engine runs (products, prices, capacities, customers, restocking, copy). The catalogue points to it with `playableDef` instead of repeating it |
| Land (config) | `src/world-config.js` | Plots, their size, unlock condition and `price` |
| Registry (pure rules) | `src/business-registry.js` | Lookups, `applyUpgrades`, `upgradeCheck`, `checkRequirements`, `opportunityState`, `plotPurchaseCheck`, `hiringSlots`, `staffRoles`, `equipmentCost`, `plannedRunningCost`. No `G`, DOM or randomness; tested in Node |
| Ownership (game state) | `src/empire.js` | `G.empire`, `resolveBusinessDef`, `buyUpgrade`, `buyPlot`, `getOpportunities`, `getHiringStatus`, `empireUpkeepPerDay` |
| UI | `src/ui/game-panels/{businesses,opportunity,build,employees}.js` | Opportunity list and detail sheet, upgrades and plots, hiring status |

The core economy is shared, not copied: the ledger (`inventory.js`), customers (`customer.js`), day cycle and costs (`business.js`, `economy.js`), saving and idle income (`save.js`, `offline.js`) all take a business definition. `getBusinessDef()` returns the definition with the owned upgrades applied (`resolveBusinessDef`), so every system sees the same capacities and demand.

## Catalogue fields

| Field | Meaning |
|-------|---------|
| `id`, `order` | Business id (same key as `BUSINESS_CAST` in `character-config.js`) and position in the approved order |
| `status` | `playable` (a definition exists and runs) or `planned` (configuration only) |
| `model` | `retail` (buys and resells stock; supported), `food` (cooks orders from ingredients; not built), `service` (sells chair or bay time, uses consumables; not built) |
| `playableDef` | `BUSINESSES` key for a playable business, else `null` |
| `location.plotId` | Plot in `TOWNSHIP_WORLD.plots`; each business has its own |
| `purchase.note` | Copy for a business owned from the start |
| `unlock` | `totalRevenue`, `level` (player level) and `owns` (business ids) |
| `operating.utilitiesPerDay` | Electricity, water and gas; wages come from the staff |
| `products` (food) | `price`, `prepSeconds`, `recipe` (ingredient id → units) |
| `services` (service) | `price`, `minutes`, `consumables` (id → units) |
| `ingredients` / `consumables` | Stock requirements: `unitCost`, `storeCap`, `perishableDays` |
| `equipment` | Fit-out items and cost; their sum plus the land price is the cost to open |
| `employees` | `role`, `title`, exact `characterId`, `wagePerDay`, `slots`, note |
| `customers` | `cast` (`BUSINESS_CAST` key) and `types` with exact walking `characterId`, `profile`, `weight`, `budget`, `likes` |
| `upgrades` | `id`, `title`, `cost`, `requires`, `text`, `effects` |
| `assets` | `building` (`sprite` = `township.json` key, `status` ready / blocked / missing, `note`), `icon` path, other art with status |
| `missingSystems` | Keys of `MISSING_SYSTEM_TEXT`: what must exist before the business can be playable |

Prices are Rand balancing defaults, not real supplier prices. The spaza's products, staff and customers stay in `SPAZA_BUSINESS`.

## The five businesses

| # | Business | Status | Plot | Unlock | Cost to open | Waiting for |
|---|----------|--------|------|--------|--------------|-------------|
| 1 | Spaza Shop | **Playable** | `lot_spaza` (owned) | — | owned from the start | — |
| 2 | Kota Takeaway | Coming soon | `plot_kota` | R25,000 revenue, level 5, owns spaza | R15,800 | recipes, perishables, more than one business, kota interior art |
| 3 | Barber Shop | Coming soon | `plot_barber` | R75,000, level 7, owns kota | R14,700 | service queue, more than one business, barber interior art, seated animation |
| 4 | Car Wash | Coming soon | `plot_east` | R150,000, level 9, owns barber | R23,500 | service queue, vehicles, more than one business, clean building art |
| 5 | Hair Salon | Coming soon | `plot_corner` | R250,000, level 10, owns car wash | R15,500 | service queue, more than one business, clean building art, seated animation |

Each business requires the one before it, which enforces the approved order.

## What works now and what is configuration only

| Feature | State |
|---------|-------|
| Business ownership | **Works.** `G.empire.businesses` records the spaza (plot, upgrades, day opened); saved and migrated |
| Location | **Works.** Every business has its own plot; "View site" moves the camera there |
| Initial purchase cost | Shown (land price plus equipment). Opening a business is configuration only |
| Operating expenses | **Works** for the spaza (rooms, wages, upgrade upkeep in `calculateDailyCosts`). Shown for future businesses |
| Revenue, inventory, customer demand, performance | **Work** for the spaza through the shared ledger and dashboard. Future businesses carry prices, stock and customer types only |
| Employees | Shown. Hiring status **works** (roles, slots, why no one can be hired); hiring a new person is configuration only (see below) |
| Upgrades | **Work** for the spaza: storeroom racks (R1,500, storeroom +50%) and second drinks fridge (R2,200 after the racks: cold drink and water shelves ×2, their demand ×1.2, electricity R8 a day). Future upgrades are configuration only |
| Unlock requirements | **Work.** Revenue, level and previous-business progress is tracked live for every business |
| Business opportunities | **Work.** Businesses panel lists all five in order; Details opens the opportunity sheet |
| Purchasing commercial plots | Rule and purchase code **work** (`buyPlot`), but a plot goes on sale only when its planned business can be opened, so nothing is for sale. The Build panel shows the price and "Not for sale yet" |
| Opening a second business | Configuration only: `G.business` holds one ledger and the simulation runs one shop |

### Why no one can be hired

Every person in the game is a different character, and one character never plays two people. The spaza's only staff role, shop assistant (`emp_shop_assistant`, Thandi), is filled. A second position needs a second staff character with walk, idle and work art; none exists for the spaza. `hiringSlots` reports `full`, `character_in_use` or `not_playable` accordingly. The future businesses each have one animated employee; their second-cook, second-barber and similar positions need new art.

### Upgrade effects

Effects the engine applies (`SUPPORTED_UPGRADE_EFFECTS`): `storeCapMult` (all products), `shelfCapMult` and `demandMult` (per product; demand is capped at 1), `upkeepPerDay`. Other keys in future upgrades (`prepSlots`, `serviceSlots`, `patienceMult`, `retailCorner`) are design notes for systems that do not exist yet; an upgrade with any of them is refused as `not_supported`. Upgrades do not change the building picture: spaza level 2–4 art carries third-party marks (`docs/TRADEMARK_REPLACEMENTS.md`).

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
