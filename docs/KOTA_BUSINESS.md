# Kota Takeaway

The second playable business. It runs beside the spaza with its own ledger, cook, customers and premises. Phase 2 of the Kota work (the business foundation) delivers stage 1, a counter takeaway. Stages 2–5 (food joint, mini restaurant, full restaurant, franchise) are not built yet; see `docs/KOTA_AUDIT.md` for the plan and the owner decisions.

## Playing it

1. Unlock: R25,000 total takings, player level 5 and an owned spaza (`business-catalog.js`, `unlock`).
2. Buy the Kota site (R6,000). The kitchen room is placed on the site straight away (`world.js` `ensurePremises`, layout `kota_1`).
3. Setup checklist: double deep fryer (R3,500), flat-top griddle (R2,000), prep counter and serving hatch (R1,800), drinks fridge (R2,500), opening ingredients, and the cook (Sipho, R130 a day).
4. Open. Customers walk in along School Street, order at the hatch, wait, collect and pay.

The Kitchen panel (Businesses → Kota → Kitchen) shows the cook on shift, the order queue, the menu (with the equipment each item still needs), ingredient stock with a buy button per ingredient and "Order low ingredients", and today's cooked, wasted and lost orders.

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

Nothing is multiplied: takings are menu prices, cost of goods is the average ingredient cost, and the daily costs are the kitchen's rent (R30, `ROOM_COSTS.kota_kitchen`), the cook's wage (R130), utilities (R35) and any upgrade upkeep. These are booked to the Kota ledger at day close and taken from the shared wallet with the spaza's costs (`simulation.js` books the spaza's ledger with the remainder).

A quarter kota (R30) costs R10.70 in ingredients and a full house kota (R55) costs R21.80. With the shop's R195 a day in fixed costs, it breaks even at about 10 quarter kotas a day.

### Upgrades

- Second fryer (R3,000, R10 a day): each cook works on two orders at once (`prepSlots`).
- Outside benches (R1,800, after the fryer): full kotas and cold drinks are liked 1.2 times as much (`demandMult` on the roster's likes).

## Save

Save version 6 stores `ledgers` (one per food business) and each staff member's `businessId`. A version 5 save loads with `ledgers: {}` and every staff member assigned to the spaza. Orders in progress are not saved: the queue starts empty after a reload. After loading, the Kota's staff start at the Kota's door. See `docs/SAVE_SYSTEM.md`.

## Limits of stage 1

- **No idle trading.** The Kota sells only while the game runs. Time away charges its daily costs (rent, wage, utilities) but earns nothing, so a long absence costs money. The spaza's idle income is unchanged.
- **Ingredients do not spoil.** The catalogue lists `perishableDays`, but nothing uses them yet.
- **One cook.** `emp_kota_cook` is the only animated Kota employee. The static cooks are planned for fixed stations in later stages.
- **The cook's pose.** He stands at his station in the idle pose while cooking; there is no cooking animation.
- No product art: the menu and ingredients are text.

## Tests

`node tools/kitchen-test.mjs` (15 tests): the definition matches the catalogue, every item makes a profit, ingredient buying and average cost, cooking consumes the recipe, reservations, an order sells once, waste, day close, stock status, what customers order, money is conserved, and the upgrades. `tools/save-test.mjs` covers the v5 → v6 migration and a Kota round trip.

Browser checks (new save and existing saves): buying, equipping, stocking, hiring and opening the Kota; ten game days of sales beside a trading spaza; the cook stays at the hatch; saving and reloading restores the ledger, ingredients, cook and premises and trading continues; a version 5 save (spaza only) loads and the spaza keeps trading.
