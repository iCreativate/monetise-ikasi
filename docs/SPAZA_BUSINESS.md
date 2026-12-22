# Spaza Shop — first playable business

The player's spaza in the township is a working shop: stock is bought at wholesale, refilled onto shelves, sold to customers at the counter, and every rand is accounted for. Office-style client projects are switched off for this business (`clientProjects: false`), so sales are the only income.

## Buying and opening the spaza

The player does not start with the spaza. A new game has R5,000 (`NEW_GAME.startCash`) and the spaza is for sale in the Businesses marketplace (lifecycle in `docs/BUSINESS_FRAMEWORK.md`).

| Step | Cost | Where |
|------|------|-------|
| Buy the premises | R1,200 | `lot_spaza.price` in `src/world-config.js` |
| Shelving and display racks, counter and till, drinks fridge | R350 + R250 + R400 | spaza `equipment` in `src/business-catalog.js` |
| Opening stock, at least R500 at cost | R1,421.00 with each product's `openingQty` | `setup.minStockValue` |
| Hire the shop assistant | Thandi, `emp_shop_assistant`, role `shop_assistant`, R100/day from the day she is hired, posted at the shopfront counter | `SPAZA_BUSINESS.assistant` |

Buying the default first order leaves about R1,330 cash for wages, rent (R20/day once owned) and restocking. Stock is a real purchase, so no money is created. Customers only come once the shop is opened.

## Catalogue

Rand values are balancing defaults, not supplier prices. All are in `src/business-config.js`.

| Product | Cost | Price | Margin | Shelf | Storeroom | Order qty | Demand |
|---------|------|-------|--------|-------|-----------|-----------|--------|
| Cool drink 500 ml | R9.50 | R15.50 | 39% | 24 | 72 | 24 | high |
| Bottled water 500 ml | R5.00 | R9.00 | 44% | 12 | 48 | 12 | medium |
| Bread loaf | R15.50 | R21.00 | 26% | 12 | 24 | 10 | high |
| Milk 1 L | R16.00 | R22.00 | 27% | 10 | 24 | 8 | high |
| Eggs (6) | R19.00 | R27.50 | 31% | 8 | 18 | 6 | medium |
| Chips packet | R6.50 | R11.00 | 41% | 24 | 60 | 20 | high |
| Sweets pack | R4.00 | R6.50 | 38% | 24 | 60 | 20 | medium |
| Chocolate bar | R9.00 | R14.50 | 38% | 16 | 36 | 12 | medium |
| Cooking oil 750 ml | R28.00 | R38.50 | 27% | 6 | 12 | 4 | low |
| Sugar 1 kg | R20.00 | R27.50 | 27% | 6 | 15 | 5 | low |
| Rice 1 kg | R22.00 | R31.00 | 29% | 6 | 15 | 5 | low |
| Household essentials | R12.00 | R17.50 | 31% | 10 | 24 | 8 | medium |

Demand labels come from the `demand` weight (≥ 0.6 high, ≥ 0.35 medium).

## Rules

**Ledger (`src/inventory.js`).** Business-agnostic and free of game state, so other shop-style businesses can reuse it with their own catalogue. All money is integer cents. Every operation validates fully before changing anything, so a refused call leaves cash and stock exactly as they were.

- *Purchase*: whole positive quantity, known product, fits the storeroom (`storeCap`), enough cash. Stock lands in the storeroom; unit cost is a weighted average so COGS stays right if wholesale prices change.
- *Restock*: storeroom → shelf, up to `shelfCap`. Thandi tops up the emptiest shelf every 25 ticks (6 units); the dashboard's **Restock shelves** button fills everything at once.
- *Sale*: all-or-nothing basket. Repeated lines for one product are combined before checking shelf stock; storeroom stock is not sellable. Cash rises by the selling price, revenue and COGS are recorded, and the transaction id is remembered so the same sale cannot be applied twice.
- *Day close*: net profit = revenue − COGS − operating expenses (wages, rent). Stock purchases are not expenses; they become stock value and reach profit through COGS. The game's daily profit history uses the same formula.

**Customers (`src/customer.js`, `src/business.js`, `src/visitor.js`).** Arrivals: 20 a day at reputation 50, scaled by reputation, up to 14 on the map and 6 in the shop. Customers are library characters who walk in from the street, browse the display holding what they want, pick a basket that fits the shelf and their spending money, and pay at the counter; the assistant quotes the real total and the sale is committed when the conversation ends. Some leave without buying (nothing in stock, too dear, just looking, or a missing item). Finding nothing costs 0.4 reputation; each complete sale adds 0.25 (reputation is rounded daily after a 0.3 decay, so smaller gains vanish). Full detail: [SPAZA_CUSTOMERS.md](SPAZA_CUSTOMERS.md).

The counter serves up to 3 customers at once (one per customer spot). Customers never stand on staff spots. The assistant waits at the counter instead of wandering, and serves from where she stands.

**Warnings.** A toast fires once when a product runs low (shelf + storeroom ≤ 25% of shelf capacity) and once when it sells out; ordering resets the warning.

## Dashboard

**🏪 Shop** in the HUD opens the dashboard: cash, stock value at cost, today's revenue, COGS, gross profit, daily expenses (charged at day end), net profit, stock bought, sales and walk-outs, yesterday's closed figures, products running low, and every product with shelf/storeroom levels, cost, price, margin and demand. Each product has an **Order** button for its reorder quantity, trimmed to storeroom space and cash; it shows "Storeroom full" or "Not enough cash" when nothing can be ordered. Amounts use `formatMoney(…, { cents: true })`, e.g. `R1,250.00`. All labels are in `SPAZA_BUSINESS.strings`.

## Measured balance

Simulated in the browser with the real game code (`simulationTick` driven directly, rendering off):

| Player | 20 days |
|--------|---------|
| Reorders when a product falls to half a shelf | 8–11 sales/day, net −R61 on day 1 then mostly positive, **+R309.50** total, reputation 35 → 72, no walk-outs |
| Never reorders | Sells out by day 8, walk-outs rise to 10/day, reputation 39 → 20, losing R140/day |

Measured before walking customers were added; with street entry and browsing, sales are about 10% lower (see [SPAZA_CUSTOMERS.md](SPAZA_CUSTOMERS.md#measured-balance)).

**Rebalanced in gameplay QA.** With street entry the shop lost about R25–37 a day even when run well. Measuring where customers spend their time showed the counter is not the limit: the conversation is under 3% of a visit and the assistant is idle most of the day, while walking between the street and the shop is about 63%. A visit outlasted a whole game day, so the 14-customer map cap allowed only about 10 visits a day. Shortening the counter lines barely helped (6.1 → 6.9 sales a day). Walking 50% faster (`walkSpeedMult` 1.8 → 2.7) and prices 10% higher (rounded to 50c) did:

| 37 days, reordering player | Sales/day | Net/day (last 4 days) |
|---|---|---|
| Before | 5.8 | −R37 |
| Walk 2.7 only | 7.5 | −R4 |
| Walk 2.7 + prices +10% | 7.0 | +R18 |
| Walk 2.7 + prices +10%, 73 days | 7.3 | about +R24 average (cash R3,579 → R5,578.50), single days −R20 to +R20 |

Raising the map cap to 20 added little: the character roster holds it at 16. Knobs: `customers.perDay`, `linePauses`, `wrapUpTicks`, `counterRetryTicks`, `walkSpeedMult`, `counterCapacity`, `assistant.dailyWage`, product prices.

**Rebalanced in stabilisation phase 3.** Once the owner stopped serving for free, the level 1 kiosk lost about R10–20 a day. It serves one customer at a time, and per customer the counter was held by a 30-tick wrap-up after paying and up to 30 ticks before the next customer outside noticed. Spaza customers now wrap up in `wrapUpTicks` (12), re-check the door every `counterRetryTicks` (15), and the counter lines are shorter (`linePauses` [16, 12, 10]). Measured over 12 days with `tools/township-measure.mjs`: about 10 paying customers and +R80 a day alone, about 8 and +R39 a day beside the Kota (`docs/balance.md`).

## Tests

`node tools/customer-test.mjs` — 16 shopping-decision checks (see [SPAZA_CUSTOMERS.md](SPAZA_CUSTOMERS.md#tests)).

`node tools/business-ledger-test.mjs` — 25 checks: catalogue validity, opening stock within budget and paid from cash, purchases, insufficient funds, exact-funds purchase, storeroom limits, invalid quantities and products, restock limits, sales updating stock/cash/revenue/COGS, out-of-stock and storeroom-only stock, combined basket lines, duplicate transactions, invalid baskets and prices, a 5,000-step random run with no negative stock or cash, money conservation (cash + stock at cost changes only by gross profit), weighted average cost, day close, low/out status, and plain-data serialisation.

## Not done yet

- Save/load: `G.business` is plain data and ready for it, but nothing saves it.
- Price setting, supplier choice, delivery delay, perishables (bread and milk do not spoil), theft and credit sales.
- Hiring is still the office hire list; a second shop assistant can be hired but is not given a sprite or a counter post.
- Older UI still writes `$` in places (project cards, events, loan modal, game-over, some analytics); the HUD, shop, build and hire costs, raise and loan toasts use Rand.
- The level intro ("The Garage") and upstream tutorial hints are office-themed.
- `tools/balance-sim.js` models the office economy only.
- Assistant work clips are waist-up busts meant for behind-counter placement; she uses walk and idle (her idle already shows the card machine).
