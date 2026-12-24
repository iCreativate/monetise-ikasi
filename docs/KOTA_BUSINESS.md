# Kota Takeaway

The second playable business. It runs beside the spaza with its own ledger, cook, customers and premises. Stage 1 is a counter takeaway, stage 2 (premises level 2) a food joint, stage 3 (premises level 3) a mini restaurant, stage 4 (premises level 4) a full restaurant, and stage 5 (premises level 5) a franchise flagship. See `docs/KOTA_AUDIT.md` for the plan and the owner decisions.

## Playing it

1. Unlock: R25,000 total takings, player level 5 and an owned spaza (`business-catalog.js`, `unlock`).
2. Buy the Kota site (R6,000). The kitchen room is placed on the site straight away (`world.js` `ensurePremises`, layout `kota_1`).
3. Setup checklist: double deep fryer (R3,500), flat-top griddle (R2,000), prep counter and serving hatch (R1,800), drinks fridge (R2,500), opening ingredients, and the cook (Sipho, R130 a day).
4. Open. Customers walk in along School Street, order at the hatch, wait, collect and pay.

The Kitchen panel (Businesses → Kota → Kitchen) shows the cook on shift, the order queue, the menu (with the equipment each item still needs, and a price control per item: `docs/FINANCE.md`), ingredient stock with a buy button per ingredient and "Order low ingredients", and today's cooked, wasted and lost orders.

## How it works

| Part | Where | What it does |
|---|---|---|
| Definition | `business-config.js` `KOTA_BUSINESS` | Menu (price, prep time, equipment needed, recipe), ingredients (unit cost, storeroom cap, reorder quantity), the cook, kitchen speed, customer roster, strings |
| Rules | `kitchen.js` | Pure functions in cents: buying ingredients at average cost, reserving and consuming a recipe, selling, wasting, lost sales, day close, what a customer orders |
| Runtime | `food.js` | Ledger in `G.ledgers[id]`, staff, ordering, the kitchen tick, arrivals, day close, the dashboard |
| Customers | `food-customer.js` | `FoodCustomer`: arrive → queue → hatch → order → wait → collect → leave |
| Premises | `interior-config.js` `kota_1`, `world-config.js` `premisesLayouts.kota_1` | 7 × 6 room; cook stands at the work tiles behind the hatch; customers at two hatch tiles and seven waiting tiles on the pavement; their own street entries on School Street and the taxi route |
| Picture | `scene-config.js` `kota_1`, `assets/world/scenes/kota_1_building.png` | Image 1 (`1. Kota Shop 1.png`), placed like a world building (`fit: 'slab'`) with a hole in the front layer where the hatch is, so the cook is seen through it |

### Orders

A customer chooses items by their `likes`, budget and how many items they want, from what can be made right now (equipment owned and ingredients not reserved by earlier orders). If nothing they want can be made, it is a lost sale (reputation −0.4). Otherwise the order is queued and the ingredients are reserved.

Each cook on shift (in the kitchen and not on a break) works on `slotsPerCook` orders at once. Starting an order consumes its recipe at average cost; it is ready after the slowest item's `prepTicks`. The customer pays on collection (revenue, cost of goods and reputation +0.25 are booked then). A customer who runs out of patience leaves; food already cooking or cooked for them is wasted, and its cost stays in cost of goods.

### Money

Nothing is multiplied: takings are the kitchen's own menu prices (the catalogue price unless the player set one; the price agreed when the order is taken is what the customer pays), cost of goods is the average ingredient cost, and the daily costs are the kitchen's rent (R30, `ROOM_COSTS.kota_kitchen`), the cook's wage (R130), utilities (R35) and any upgrade upkeep. These are booked to the Kota ledger at day close, line by line, and taken from the shared wallet with the spaza's costs; each business is charged only its own (`src/finance.js`, `docs/FINANCE.md`).

A quarter kota (R30) costs R10.70 in ingredients and a full house kota (R55) costs R21.80. With the shop's R195 a day in fixed costs, it breaks even at about 10 quarter kotas a day. Measured at stage 1 with one cook it sells about 11 orders a day and makes about R60 a day (`docs/balance.md`, phase 3).

### At the hatch

The hatch has two spots and seven waiting spots. A customer walks in from the street without reserving a spot and takes a free hatch spot when they get there; otherwise they wait, leaving two waiting spots free for customers whose food is being made. When a hatch spot frees, the waiting customer nearest it takes it. After ordering, a customer whose order is already cooking stays at the hatch; one whose order is still waiting for the cook steps aside and comes back to collect. Holding a hatch spot during the long walk in, or walking aside and back for food that is nearly ready, kept the hatch busy without serving anyone.

### Upgrades

- Second fryer (R3,000, R10 a day): each cook works on two orders at once (`prepSlots`).
- Outside benches (R1,800, after the fryer): full kotas and cold drinks are liked 1.2 times as much (`demandMult` on the roster's likes).
- Till and card machine (R1,500, R3 a day, food joint only): lets the cashier work.
- Chip warmer at the window (R1,200, R6 a day electricity, food joint only): lets the kitchen assistant work.
- Self-service dining tables (R3,500, R8 a day, mini restaurant only): lets the server work and lifts demand for full kotas and russian & chips by 15%.
- Host stand and POS (R6,000, R12 a day, full restaurant only): lets the restaurant manager, host and senior server work and lifts demand for full kotas (+20%), russian & chips (+15%) and cold drinks (+15%).
- Delivery scooters and dispatch (R12,000, R20 a day, franchise only): lets the branch manager and delivery rider work and lifts demand for full kotas (+25%), quarter kotas (+20%) and cold drinks (+20%).

Kota upgrades are bought in Build → Upgrades, which lists every owned business's upgrades.

## Menu by stage

Each stage adds dishes (`minLevel` on `KOTA_BUSINESS.menu`). They are cooked from the same ingredient stock, so they only sell with the equipment, ingredients and cooks to make them. Customers whose likes don't name a new dish order it by its `appeal`.

| Stage | New dish | Price | Needs |
|---|---|---|---|
| 2 food joint | Double russian kota | R65 | fryer, griddle |
| 3 mini restaurant | Chicken wings and chips | R60 | fryer; new ingredient: chicken wings (stage 3+) |
| 4 full restaurant | Family kota platter | R150 | fryer, griddle |
| 5 franchise flagship | Kota combo with drink | R70 | fryer, griddle, drinks fridge |

The Growth panel shows each stage's new dishes, workstation places, jobs, customers and running cost before you pay (`docs/GROWTH.md`).

## Stage 2: food joint

Premises level 2 costs R18,000 once total takings reach R60,000 (Businesses → Kota → Premises). The room is rebuilt as a 9 × 10 room (`world-config.js` `premisesLayouts.kota_2`, theme `kota_2`) drawn from image 3 (renovation) and image 4 (open). Traffic is 1.8 times stage 1, up to 12 customers at once, rent R30 a day more.

### Staff at fixed stations

Image 4 has room for people only behind the counter and inside the window, so every food-joint role is posted at a station (`stations` in the `kota_2` theme). Staff with a walk cycle walk from the pavement to the door when they are hired or a save is loaded; from there they are placed on their post (the interior is not walkable). A posted employee stands in the static pose, shows `working` while busy, and takes no breaks. The level 1 cook (Sipho) moves to the grill after the renovation.

| Role | Station | Hire needs | Cast | Effect |
|---|---|---|---|---|
| Kota cook (stage 1) | grill | — | Sipho | Cooks |
| Cook | stove | level 2 | Thabo, Nomvula | Cooks (another set of cook slots) |
| Prep assistant | back doorway | level 2, prep counter | Lwazi, Ayanda | Every cook works 25% faster |
| Cashier | window | level 2, till | Zanele, Bongani | Takes orders and payments; order and collection pauses 40% shorter |
| Kitchen assistant | window, chips | level 2, chip warmer | Sbu, Thandi | Makes orders that are only slap chips and cold drinks, one at a time, so the cooks keep the kotas |

A role whose fitting is not owned cannot be hired, and an employee whose fitting is sold or missing does not work (`food.js` `staffOnShift`). Each role has one position; the second cast member is hired only if the first is working elsewhere.

### Customers

The walking roster still comes in along School Street and orders at the window (tile 1,8 of the room). With the food joint, 40% of arrivals (`staticShare`) are one of the eight food-joint customers instead (`customers.staticRoster`). They have only a static pose, so they appear at a free spot — the counter inside or the window — order, wait there, collect and fade out. They have their own budgets and likes (`docs/KOTA_CAST.md`).

### Drawing

The picture is placed in a 9 × 9 box one row below the room's top (`slabTiles`), which sizes the people to the art. Two foreground pieces with a `depth` are redrawn over the people behind them: the counter (depth 4.8, so the kitchen staff stand behind it and counter customers in front) and the window front with its awning (depth 8.9, with the window cut out, so the cashier and kitchen assistant show through and window customers stand in front).

## Stage 3: mini restaurant

Premises level 3 costs R45,000 once total takings reach R150,000. The room is rebuilt as a 10 × 10 room (`world-config.js` `premisesLayouts.kota_3`, theme `kota_3`, x 24..33) drawn from image 5 (renovation) and image 6 (open). Traffic is 2.6 times stage 1, up to 16 customers at once, static share 50%, rent R55 a day more.

### Staff at fixed stations

Four new roles join the existing five, all posted at fixed stations in the kitchen, at the two tills and at the self-service pass:

| Role | Station | Hire needs | Cast | Effect |
|---|---|---|---|---|
| Head cook | back line | level 3, second fryer | Mandla, Lindiwe | Cooks and adds 20% to cooking speed |
| Server | self-service pass | level 3, dining tables | Kagiso, Naledi | Adds a 10% dine-in tip to collected orders; 25% shorter collection pause |
| Counter cashier | till 1 | level 3, till | Lerato, Sizwe | Takes orders and payments; 45% shorter order and collection pauses |
| Pass assistant | pass | level 3, chip warmer | Bheki, Palesa | Makes slap chips and cold drink orders |

### Customers

Eight mini-restaurant static customers (`cus_kota_mr_*`) join `staticRoster` at level 3 and appear at the counter, dining hall or entrance spots.

## Stage 4: full restaurant

Premises level 4 costs R90,000 once total takings reach R350,000. The room is rebuilt as a 10 × 10 room (`world-config.js` `premisesLayouts.kota_4`, theme `kota_4`, x 24..33) drawn from image 7 (renovation) and image 8 (open). Traffic is 3.6 times stage 1, up to 20 customers at once, static share 55%, rent R95 a day more.

### Staff at fixed stations

Four new roles join the existing nine:

| Role | Station | Hire needs | Cast | Effect |
|---|---|---|---|---|
| Restaurant manager | front-of-house | level 4, host stand | Vusi, Nomsa | +25% cooking speed and +8% dine-in tip |
| Senior chef | kitchen line | level 4, second fryer | Jabulani, Zinhle | Cooks and adds +25% cooking speed |
| Host | host stand | level 4, host stand | Precious, Sello | Takes orders and payments; 50% shorter order and collection pauses |
| Senior server | dining floor | level 4, host stand | Tshepo, Mpho | +12% dine-in tip and 30% shorter collection pause |

### Customers

Eight full-restaurant static customers (`cus_kota_fr_*`) join `staticRoster` at level 4.

## Stage 5: franchise flagship

Premises level 5 costs R180,000 once total takings reach R750,000. It reuses the flagship `kota_4` layout (images 7 and 8) with 5× stage 1 traffic, up to 24 customers at once, static share 60%, rent R140 a day more.

### Staff at fixed stations

Three new roles join the existing thirteen:

| Role | Station | Hire needs | Cast | Effect |
|---|---|---|---|---|
| Branch manager | front-of-house | level 5, delivery fleet | Themba, Kgomotso | +30% cooking speed and +10% dine-in tip |
| Franchise chef | kitchen line | level 5, second fryer | Musa, Dineo | Cooks and adds +30% cooking speed |
| Delivery rider | delivery bay | level 5, delivery fleet | Sifiso, Boitumelo | +15% delivery fee/tip on orders and 35% shorter collection pause |

### Customers

Two franchise static customers (`cus_kota_fc_blazer_bag`, `cus_kota_fc_teen`) join `staticRoster` at level 5.

## Save

Save version 6 stores `ledgers` (one per food business) and each staff member's `businessId`. A version 5 save loads with `ledgers: {}` and every staff member assigned to the spaza. Orders in progress are not saved: the queue starts empty after a reload. After loading, the Kota's staff start at the Kota's door; posted staff go straight to their station (the station comes from the role, so it is not saved). The premises level and the till and chip warmer are part of the business record. Static customers are not saved, like the order queue. See `docs/SAVE_SYSTEM.md`.

## Limits

- **Idle trading is simplified.** While the player is away the Kota trades on the same clock as the spaza (`docs/SAVE_SYSTEM.md`): its measured customers order from the menu, the kitchen uses ingredients by recipe and customers pay, limited by how many orders its cooks can make. Tips, waiting customers giving up and reputation changes happen only in live play.
- **Ingredients do not spoil.** The catalogue lists `perishableDays`, but nothing uses them yet.
- **Limited animation for the food-joint cast.** The eight food-joint staff now have walk cycles (registered 21 Dec 2026, `tools/asset-audit/p9-kota-fj-walk.py`), in all eight directions, but they walk only from the pavement to the door and stand still at their station while working; idle, work and rest clips still do not exist, and static customers fade in and out instead of walking. Missing shots are listed in `docs/CHARACTER_MISSING_SHOTS.md`.
- **The cook's pose.** Sipho stands at his station in the idle pose while cooking; there is no cooking animation.
- **No seating.** The tables in image 4 are scenery; dine-in is planned as a self-service stand in a later stage.
- No product art: the menu and ingredients are text.

## Tests

`node tools/kitchen-test.mjs` (15 tests): the definition matches the catalogue, every item makes a profit, ingredient buying and average cost, cooking consumes the recipe, reservations, an order sells once, waste, day close, stock status, what customers order, money is conserved, and the upgrades. `tools/save-test.mjs` covers the v5 → v6 migration and a Kota round trip.

Browser checks (new save and existing saves): buying, equipping, stocking, hiring and opening the Kota; ten game days of sales beside a trading spaza; the cook stays at the hatch; saving and reloading restores the ledger, ingredients, cook and premises and trading continues; a version 5 save (spaza only) loads and the spaza keeps trading.

Stage 2 browser checks (new save): upgrading an open stage 1 Kota to the food joint (Sipho moves to the grill); the cashier and kitchen assistant are refused until the till and chip warmer are bought, and every role hires its first cast member; five game days of trading with all eight static customers and all six walking customers served, cooks and the kitchen assistant both preparing orders and the cashier answering; staff stay at their stations; the counter and window foreground pieces draw in the right order; saving and reloading restores the level, upgrades and all five staff at their stations, and trading continues. `tools/ownership-test.mjs` checks level 2 is the Kota's top level; `tools/business-catalog-test.mjs` checks every cast member and static customer has a static pose.
