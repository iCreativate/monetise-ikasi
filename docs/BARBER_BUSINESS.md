# Barber shop

The third playable business and the first **service business**: customers pay for time in a chair, not for goods. It runs on the Kota's order engine (`src/food.js`, `src/kitchen.js`, `src/food-customer.js`), so it shares ledgers, day-close books, payroll, equipment wear, automation, offline trading, saves and the Growth panel with the Kota. The hair salon and car wash will use the same engine.

## How a service business maps onto the order engine

| Service business | Engine field | Barber |
|---|---|---|
| a service | a `menu` item | haircut, fade, beard trim, kids cut, line-up, and more by level |
| chair time | `prepTicks` (1.25 ticks a minute; a day is 600 ticks) | haircut 25 min = 31 ticks |
| what the service is done with | `needs` (equipment or upgrade ids) | barber chair and clippers; the hot towel shave also needs the hot towel cabinet |
| supplies used up | `recipe` → `ingredients` | razor blades, neck strips, clipper spray; shaving cream (level 2), hair colour (level 3) |
| the person doing the work | a `cooks: true` role | barber, senior barber |
| booking in and taking money | a `takesOrders: true` role | receptionist (level 2) |
| making everyone quicker | `prepSpeed` | assistant +15%, senior barber +10% |
| one customer per barber | `kitchen.slotsPerCook: 1` | |
| served in a chair | `kitchen.seated: true` | see below |

`isOrderModel(model)` (`src/business-registry.js`) is true for `food` and `service`. Every place that used to check `model === 'food'` (buying, staff arrival, upgrades, scene state, `isFoodBusiness`) uses it.

### Being served in a chair

With `kitchen.seated`, a customer:

1. books in at the counter (`customerTiles`) with the receptionist, or with a barber when there is no receptionist;
2. sits in a free chair (`seatTiles` in the interior theme, `room.seatPositions`) once their barber starts;
3. is worked on only while seated: `seatedFor` in `src/food.js` holds the work until `order.seated` is set (premises with no chairs do not wait);
4. walks back to the counter to pay, then leaves.

A customer who gives up mid-service has their supplies booked as waste, as an abandoned Kota order is.

## Definition

- **Runtime definition:** `BARBER_BUSINESS` in `src/business-config.js` (services, supplies, staff, customers, speech).
- **Catalogue entry:** `barber_shop` in `src/business-catalog.js` (price, unlock, equipment with wear, workstations, employees, upgrades, premises levels).
- **Room:** `barber_room` in `src/config.js` (rent R25 a day). Roles are in `AGENT_ROLES` and `AGENT_SALARY`.
- **Site:** `plot_barber` (x 34–41, y 4–11, R6,000). It unlocks at R75,000 total revenue, level 7, and owning the Kota.

Opening costs: R6,000 premises, R8,700 equipment (chair R4,500, clippers R1,800, mirror station R1,500, steriliser R900) and at least R200 of supplies. Daily running cost with one barber: wage R140, rent R25, electricity R20.

## Growth

| Level | Stage | Cost | Requires | Chairs | Adds |
|---|---|---|---|---|---|
| 1 | Barber shop | included | — | 1 (2 with Second chair) | the five opening services, the waiting bench |
| 2 | Barber shop with reception | R15,000 | R160,000 total revenue | +1 | reception desk and receptionist, hot towel shave (with the hot towel cabinet), professional clippers; customers ×1.6, R20 a day |
| 3 | Barber lounge | R40,000 | R400,000 total revenue | +2 | senior barber, fade with design, colour and fade (with the colour station); customers ×2.4, R45 a day |

| Fitting | Cost | From level | What it does |
|---|---|---|---|
| Second chair | R5,000 | 1 | one more chair, so a second barber can work (R3 a day) |
| Waiting bench | R1,200 | 1 | customers wait 40% longer (`patienceMult`) |
| Reception desk and card machine | R2,500 | 2 | lets a receptionist work (R4 a day) |
| Hot towel cabinet | R2,200 | 2 | the hot towel shave can be offered (R5 a day) |
| Professional clipper set | R3,500 | 2 | every service 20% quicker (`serviceSpeedMult`); lets a senior barber work (R3 a day) |
| Colour station | R4,000 | 3 | the colour and fade can be offered (R6 a day) |

More chairs only pay when there are customers to fill them: a second barber costs R140 a day. The Growth panel shows each level's real changes and an estimate from recent trading.

## Premises layouts

Each premises level is an interior theme in `src/interior-config.js` (`barber_1` 6×6, `barber_2` 8×7, `barber_3` 8×8), placed by `plan.premisesLayouts` in `src/world-config.js`. Every layout keeps its door on School Street and grows back into the plot. Customers come from School Street and the taxi route.

No barber interior art has been supplied, so the room is drawn procedurally: a shelf for each mirror station, a chair for each barber chair, a couch for the waiting bench and a till for the reception desk. The barber building sprite is shown on the plot until the premises are bought, then the procedural room replaces it (`src/renderer/world.js`). Customers stand at the chair while they are served, because no customer has a seated animation.

## Panels

The Kitchen panel shows the service copy for a service business (`GAME_UI.strings.services`): services, barbers at work, supplies. The Business panel's buttons say "Buy supplies" and "Services and supplies".

## Measured trading

`node tools/township-measure.mjs --business barber --days 8`, one barber, level 1, starting reputation (35): about 5.4 customers and R270 revenue a day, net about +R70. Results vary from day to day; see `docs/balance.md`.

## Verification

- `node tools/barber-test.mjs` (9 tests): definition against the catalogue, services and supplies by level, staff, chairs by level, upgrade effects, premises layouts (plot, door, seats, free floor), a haircut through the ledger, no supplies means no service.
- `node tools/barber-check.mjs [--shot out.png]`: headless Chrome. Buys and sets up the shop, trades for two days and checks customers sit down before they are served, supplies and running costs, the second chair, level 2 with a receptionist and the hot towel shave, the Services panel, save and reload, and no console errors.
