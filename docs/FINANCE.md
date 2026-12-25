# Business books (profit and loss)

Every owned business keeps its own books, in cents: the spaza in `G.business` (`src/inventory.js`), each food business in `G.ledgers[id]` (`src/kitchen.js`). `src/finance.js` works out which running costs belong to which business and summarises the history; the ledgers book the money. All businesses share one wallet, `G.money`.

## What is booked where

| Money | When | Booked as | In net profit |
|-------|------|-----------|---------------|
| Takings | A customer pays (spaza checkout, Kota collection, idle trading) | `revenueCents` | Yes |
| Stock and ingredients bought | Order placed (cash leaves now) | `purchasesCents`; the stock is held at average cost | No, only when sold |
| Cost of goods | Item sold, or food wasted (cooked and not collected) | `cogsCents` (`wasteCents` shows the waste part) | Yes |
| Wages | Day close | `costs.wagesCents`: salaries of the business's own staff (`staffOf`); the owner draws none | Yes |
| Rent | Day close | `costs.rentCents`: `ROOM_COSTS` of the rooms whose `premisesOf` is the business; the first room on the map is free for the first 7 days (`ECONOMY.grace_period_days`) | Yes |
| Utilities | Day close | `costs.utilitiesCents`: `utilitiesPerDay` of the definition (Kota gas and power R35; spaza none) | Yes |
| Upkeep | Day close | `costs.upkeepCents`: running cost of owned upgrades and the premises level | Yes |
| Capital: purchase, equipment, upgrades, premises | Bought | `capitalCents` for the day, and `G.empire.businesses[id].costs` | No, it is an investment |

Gross profit = takings − cost of goods. Net profit = gross profit − (wages + rent + utilities + upkeep).

Running costs are charged once per business per day, when the day closes, while the business is owned: in setup, open or temporarily closed (a closed business takes nothing and still pays). A business not owned pays nothing. In a township run `calculateDailyCosts()` is the sum of the owned businesses' cost lines (`townshipDailyCosts`), and the same lines are booked to each ledger (`allCostLines()` is computed once per close and passed to both), so the cash charged always equals the costs booked. Office costs (perks, marketing, rooms not belonging to a business) are not charged in a township run.

Day close (`closeLedgerDay` in `inventory.js`, used by both ledger kinds):
- `yesterday` = the day's accounts plus `costs` (the four lines), `expensesCents`, `grossCents`, `netCents`;
- `stats.expensesCents` and `stats.costs` add the day (lifetime totals);
- `history` keeps the last `FINANCE.historyDays` (30) closed days, newest last: day, takings, cost of goods, gross, the four cost lines, expenses, net, stock bought, capital, waste, sales, lost sales;
- a new day starts at zero.

Time away closes days the same way (`save.js` `endDay`), so idle days appear in the history.

## Cash reconciliation

With no loans or events, for any period:

    cash change = takings − stock bought − capital − running costs
    net profit  = takings − cost of goods − running costs
    stock held at the end = stock held at the start + stock bought − cost of goods

`tools/finance-check.mjs` checks all three in the real game, and `tools/auto-stock-check.mjs` checks one spaza day product by product.

**Cash is not profit.** A day that restocks can show cash falling while the books show a profit: the stock bought is still on the shelves and only becomes a cost when it sells. The Manage panel shows both, and the cash flow line explains the difference.

## Per-product books (spaza)

Each product in `G.business.products` keeps lifetime totals since it was first stocked (`PRODUCT_BOOK_FIELDS` in `src/inventory.js`):

| Field | Added by |
|-------|----------|
| `boughtUnits` | `receiveStock` (instant buy and delivery) |
| `revenueCents`, `cogsCents` | `sellBasket`: price × units, and units × average unit cost |
| `wasteUnits`, `wasteCents` | `spoilLedger`: expired units at their cost |

Across all products, `revenueCents` adds up to the ledger's takings, and `cogsCents` plus `wasteCents` to its cost of goods (the ledger books waste inside cost of goods). `productBooks()` (`src/business.js`) gives, for one product: price, wholesale and average unit cost (delivery fees included), profit and margin per unit, whether each sale loses money, units bought, sold and held, takings, cost of goods, gross profit, and waste.

Saves from before version 15 start these totals at zero; nothing else changes.

**Where the player sees it:**
- **Inventory:** each row shows the price, profit each, margin and units sold. A price at or below cost is shown as a warning. The order sheet adds unit cost, profit per unit, units sold, takings, gross profit and expired units.
- **Manage:** the three products earning the most gross profit, and any product with a margin under 20% or selling at a loss.

## Dashboard (Businesses → Manage)

- **Money today:** takings, stock bought, capital spent, running costs due at close, shared cash, and **cash flow today** (takings − stock bought − capital − maintenance), with a note that stock bought is not a cost until sold.
- **Products** (spaza): top three by gross profit, and thin or loss-making margins.
- **Profit and loss today:** takings, cost of goods, gross profit, wages, rent, utilities, upkeep (today's rate, charged at close), net, sales, customers lost, food wasted.
- **Yesterday:** takings, cost of goods, running costs, net profit, sales.
- **Last 30 days:** a bar per closed day (profit up, loss down); trend chip (improving / steady / falling: the average net of the last 7 days against the 7 before, or against the day before with fewer days; within 10 % or R1 is steady, `FINANCE.trendDays`, `FINANCE.flatTrendShare`); net profit over the last 7 days, profitable days, best and worst day, takings, running costs, stock bought and capital over the period.
- **Investment:** purchase, setup (equipment), upgrades, premises, total invested, value.
- **Lifetime:** takings, cost of goods, gross profit, each cost line, earlier costs (running costs from before version 7 saves, which were not split by line; hidden when zero), running costs, net profit, stock bought, employees, upgrades.

## Prices (step B1)

Each business sets its own price for every product or menu item (`src/pricing.js`, numbers in `PRICING` in `business-config.js`). The catalogue price is the local market ("list") price; a business without a price of its own charges it. Prices are kept in the ledger as `prices { itemId: cents }` (saved; an item at list price has no entry) and changed with `setItemPrice(businessId, itemId, cents)` in `ownership.js`.

- **Range:** 80 % to 130 % of list, in 50c steps. Below cost is allowed; the control says how much each sale loses.
- **Who still buys:** each item a customer wants carries their own roll (0–1). Above list price they take it only if roll < (list / price) ^ e. The sensitivity e is list / (list − market cost), at least 1.5, so the list price is the most profitable price for an item on its own; an item may override it with `elasticity`. At or below list everyone who wants it takes it, and a lower price stretches a fixed budget further. Turned-down items count as "too dear" (spaza) or "budget" (Kota). The same rule runs live, at the spaza window or shelf, in the kitchen, and while the player is away.
- **Footfall:** customers a day × (price level ^ −0.6), within 0.8–1.2, where the price level is the business's prices / list, weighted by demand.
- **Reputation:** each paid customer adds `saleReputation` × a factor: 1 + 2 × the discount below list, or 1 − 6 × the markup above it (so about 17 % over list starts costing reputation), never below −1.
- **Kitchen orders** are charged the price shown when the order was taken, even if it changes while the food cooks.

Measured on the spaza (Monte Carlo through the real customer decisions, `tools/pricing-test.mjs`), gross profit per arriving customer with every price at one share of list, footfall included:

| Price level | 80 % | 90 % | 100 % | 110 % | 120 % | 130 % |
|-------------|------|------|-------|-------|-------|-------|
| Customers who buy | 96 % | 96 % | 96 % | 91 % | 83 % | 76 % |
| Gross profit per customer | R9.75 | R14.95 | **R19.18** | R18.00 | R16.07 | R14.61 |

So market prices earn the most; discounts buy reputation and footfall at a cost; dear prices lose customers and reputation. When the counter, not footfall, limits sales, a small markup can pay for a while at the cost of reputation.

## Equipment wear and maintenance (step B2)

Owned equipment has a condition from 0 to 100 stored at `G.empire.businesses[id].condition[equipmentId]` (missing = 100, saved in version 9). Rules are in `src/maintenance.js`, runtime in `src/equipment.js`, and wear/service parameters in `MAINTENANCE` (`business-config.js`) and each item's `wear` entry in `business-catalog.js`.

- **Wear:** once per operational day, right before the day's books close (live and while away), each owned item loses `perDay + perSale × today.sales` condition, floored at 0.
- **Worn (< 50):** items with `slows: 'service'` or `'cooking'` slow counter/hatch service or kitchen cooking linearly up to `×1.6` as condition approaches 0. A warning toast fires when an item crosses below 50.
- **Broken (0):** items that `needs` it are taken off sale until it is serviced (Kota menu items via `workingFittings`; spaza `soft_drink` and `milk` need `drinks_fridge`). Slowing equipment runs at `×2` when broken. An error toast fires when an item breaks.
- **Servicing:** `serviceEquipment(id, equipmentId)` restores condition to 100 immediately for `(callOut + perPoint × (100 − condition))` rands, paid from cash on the spot. It is logged as `'maintenance'` (not capital) and booked to `today.maintenanceCents` and `lifetime.maintenanceCents`. At day close `closeLedgerDay` adds `today.maintenanceCents` to the cost lines so it is included in `expensesCents` and `netCents` without being charged again at close. Expected cost if serviced around 50% condition is ~R14/day (spaza) and ~R26/day (Kota).

## Stock spoilage by batch (step B3)

Perishable products and ingredients declare `shelfLifeDays` in `src/business-config.js` (spaza: bread 4 days, milk 6, eggs 10; Kota: quarter loaf 4, polony 6, Russian sausage 7, cheese 7, egg 10). Rules are in `src/spoilage.js`.

- **Batches (FIFO):** each delivery is appended to `batches: [{ qty, daysLeft, costCents }]` on the product or ingredient state. Sales (`sellBasket`) and cooking (`startCooking`) consume from the oldest batch first.
- **Expiry:** once per day at day close, before the books close (live and while away), `spoilLedger` and `spoilFoodLedger` decrement `daysLeft` by 1 and remove any batch reaching 0. Expired units are removed from stock (shelf first, then store for spaza; store for Kota), and their cost is booked to `wasteCents` and `cogsCents` so gross profit pays for spoilage and stock reconciliation (`held = bought − cogs`) stays exact.
- **Save version 10:** `batches` are saved and normalised on load; older saves seed one fresh batch at `shelfLifeDays` for any held perishable stock so nothing spoils unfairly on upgrade.

## Unpaid wages and low-cash warnings (step B4)

Rules are in `src/payroll.js` and `PAYROLL` in `src/business-config.js`.

- **Low-cash warning:** when shared cash covers fewer than 2 days of combined running costs (`lowCashWarning`), a warning banner appears in Businesses → Manage and a warning toast fires at day close.
- **Unpaid wages:** at township day close, fixed costs (`rent`, `utilities`, `upkeep`) are paid first as far as cash allows (see *Running out of cash* below), then `settlePayroll` pays each business's wages only if remaining cash covers them. If cash is short, that business's wages go unpaid (`wagesCents = 0` in both the charge and the books, keeping cash and books reconciled): staff lose `0.25` mood (floor `0.2`), work `+20%` slower per unpaid day (`unpaidSlowFactor`), and quit after **3 consecutive unpaid days**. Paying wages in full resets `unpaidDays` to `0`.
- **Save version 11:** `unpaidDays` is saved on each staff snapshot.

## Running out of cash: arrears, closure, loans and bankruptcy

Pure rules are in `src/distress-rules.js`, the runtime in `src/distress.js`, numbers in `DISTRESS` (`src/business-config.js`), copy in `GAME_UI.strings.distress` (`src/ui-config.js`). Township runs only; the office game is unchanged.

Cash never goes below zero for running costs. At each day close (live and while away, `closeTownshipDay`):

1. **Old arrears first:** each business's unpaid rent, utilities and upkeep from earlier days are paid as far as cash allows.
2. **Today's fixed costs:** rent, utilities and upkeep are paid as far as cash allows; the rest becomes **arrears** owed by that business (`record.arrears`, by line).
3. **Wages:** paid from what is left, all or nothing per business (step B4 above).
4. **Books:** cash basis. Each business books only what it actually paid today, including arrears it cleared (`arrearsPaidToday`, folded into that day's lines). The day's charge equals the sum of booked charged lines, so cash and books still reconcile.
5. **Landlord closure:** each close with arrears adds a day (`arrearsDays`). The player is warned every day with the amount and how long is left ("closes it at the next day close" on the last day). After **3** closes in a row with arrears, an open business is closed by the landlord (`status: 'closed'`, `closedFor: 'arrears'`) and cannot reopen until the arrears are paid. Paying (Businesses panel or the business's Manage panel, **Pay**) is never automatic beyond the day close and pays as much as cash covers.
6. **Loan instalment:** collected after costs (below).
7. **Bankruptcy:** the game ends only when money is owed **and no business is trading** (all closed or in setup) for **7** closes in a row (`G.empire.distress.bankruptDays`). A red banner and a daily toast show the countdown, so the player always has days to pay, borrow or sell. Negative cash no longer ends a township run, and there is no automatic loan.

**Loans** are taken only by choice (Businesses → Loan → **Borrow**), one at a time, fixed-fee: borrow R1,000–R20,000 (capped at 50% of what has been invested in owned businesses: purchase, premises, equipment and upgrades), repay the amount plus **15%** in **4** instalments, one every **5** days. The dialog shows the fee, the total and each instalment before the player agrees. If cash cannot cover an instalment, what is short stays due and a late fee (5% of the instalment, at least R20) is added. **Repay** pays any amount early with no penalty. Loan money is financing, not takings, and repayments are not running costs: neither appears in a business's books. Office-game debt in an old township save becomes a loan with no fee (migration 13).

**While away**, the same day close runs; the away summary lists loan repayments and the notices (arrears, closures, quits).

## Selling back

Pure rules are in `src/resale-rules.js`, the runtime in `src/resale.js`, the dialogs in `src/ui/game-panels/resale-ui.js`, numbers in `DISTRESS.resale`, copy in `GAME_UI.strings.resale`. A way to raise cash that the player chooses, from the business's Manage panel; every sale shows the amount and what it means before the player agrees.

- **Stock** (Manage → **Sell stock back**): unopened stock that **does not spoil** (no `shelfLifeDays`) goes back to the wholesaler at **60%** of its average cost. The dialog lists every such item with its units, refund and cost, all chosen at first; tapping an item leaves it out, and the total underneath follows. Storeroom stock goes first, then the shelf.
- **Equipment** (Manage → equipment card → **Sell**): **40%** of its price × its condition (a R3,500 fryer at 50% fetches R700). Every item of equipment is needed to trade, so selling one from an open business closes it; the card stays with a **Buy** button, and the business reopens once the item is bought again (`checkOpen` reason `needs_equipment`). What was invested (`costs.setupCents`) drops by the item's price, which also lowers the loan limit.
- **Books:** stock sold back is a *purchase return*: the refund comes off the day's stock bought (which can then be negative) and the part not refunded is written off into cost of goods, so gross profit carries the loss and stock held = bought − cost of goods still holds. Equipment sold back is a *capital return*: the refund comes off the day's capital and never reaches profit. Cash moved = takings − stock bought − capital − costs still reconciles.
- No save change: equipment, condition, status and the day's accounts are already saved.

## End-of-day report

Pure rules are in `src/day-report-rules.js`, the runtime in `src/day-report.js`, the dialog in `src/ui/game-panels/day-report-ui.js`, copy in `GAME_UI.strings.dayReport`. Actual results only, as booked at the day close; estimates are in `docs/DECISIONS.md`.

- **When:** at each day close a toast gives the day's net across all businesses; **Businesses → Day N report** opens the full report for the last closed day (shown once any owned business has closed a day).
- **Per business:** status; takings − cost of goods = gross; the running costs **paid**, line by line (wages, rent, utilities, upkeep, maintenance); net profit; customers served and lost; lost sales **by reason**, each with what to do about it (out of stock → order more stock, too dear or over budget → check prices, waited too long → more staff or faster equipment, not on the menu → add it); how busy each staff role was while open (idle most of the day, steadily busy or barely a pause, `docs/WORKFORCE.md`); waste (already in cost of goods); maintenance; bills that could not be paid that day, what the business owes in total, and whether wages went unpaid. Then totals across businesses and cash now.
- **Lost reasons:** every lost sale is counted on the day as well as for life, in `today.lostBy { reason: count }` (shop: `nothing`, `too_dear`, `just_looking`, `walk_out`, `impatient`; food and barber: `out_of_stock`, `budget`, `not_on_menu`, `impatient`, `closed`). They add up to the day's `lostSales`.
- **Unpaid:** `closeTownshipDay` writes `today.unpaid { billsCents, owedCents, wagesUnpaid }` on each business just before its books close, so it lands on `yesterday` in live play and while away. Bills that could not be paid are owed (arrears), not booked, so they are not in that day's net profit; the report says so.
- **Save:** both fields are optional plain data; the loader keeps known reasons and a cleaned `unpaid`, and drops anything else. No version change.

## Service business ledger (step C)

Pure accounting and capacity rules for planned service businesses (`barber_shop`, `car_wash`, `hair_salon`) live in `src/service-ledger.js`. They follow the exact same ledger contract as `inventory.js` (retail) and `kitchen.js` (food) — consumables bought at weighted average cost, services priced via `src/pricing.js`, capacity computed from `minutes` per service and active staff (`serviceCapacityPerDay`), and days closed via `closeLedgerDay` (`COST_LINES`, `maintenanceCents`, 30-day `history`). The barber is now playable on the order engine instead (`docs/BARBER_BUSINESS.md`): its services are menu items and its consumables ingredients, so it keeps a kitchen ledger (`kind: 'food'`). The car wash and hair salon remain `status: 'planned'`.

## Not done yet

Runtime wiring for service businesses (barber, hair salon, car wash) and the shisanyama once their art is supplied.

## Tests

- `node tools/finance-test.mjs` (11 tests): cost lines and net; stock bought is not a running cost; capital never reaches net; each day booked once (lifetime = sum of days); 30-day cap; a bare amount booked as upkeep; kitchen lines, recipe use and waste; a random month of both ledgers reconciles cash, profit and stock to the cent; history survives save and load; long or damaged history cleaned; v6 → v9 migration.
- `node tools/pricing-test.mjs` (14 tests): range and steps, setting and clamping, sales at own prices, list price most profitable per item, who still buys, too dear, budget stretch, kitchen order prices, footfall, reputation, loading, v7 → v9 migration, and the profit table above.
- `node tools/maintenance-test.mjs` (12 tests): condition clamping, catalog wear and defaults, daily wear by sales, good/worn/broken status, slow factor, service cost, `COST_LINES` vs `CHARGED_LINES`, day close booking for spaza and Kota, `needs` declarations, v8 → v10 migration and clamping, `maintenanceCents` round-trip.
- `node tools/spoilage-test.mjs` (8 tests): FIFO batch merging and consumption, aging and expiry, spaza and Kota spoilage booking to `wasteCents`/`cogsCents` and stock reconciliation, non-perishables, v9 → v11 migration and clamping.
- `node tools/payroll-test.mjs` (6 tests): low-cash warning threshold (< 2 days), `unpaidSlowFactor`, full payroll settlement, unpaid wages (0 booked, mood drop), quitting after 3 consecutive unpaid days, v10 → v11 migration.
- `node tools/distress-test.mjs` (13 tests): everything paid with enough cash; bills paid as far as cash goes with the rest owed and cash never below zero; earlier arrears collected first and booked when paid; negative cash treated as none; `payLines` order; landlord closure after 3 closes with warnings first; bankruptcy only with nothing trading; loan offer cap; fixed-fee terms; instalments; a missed instalment's late fee; early repayment; v13 → v14 migration.
- `node tools/spaza-audit.mjs [--days 8] [--mode instant|deliveries|auto] [--level 1] [--staff shop_assistant,...] [--budget 1000]` (headless Chrome): prints each closed spaza day's real books and the cash moved against them, under one buying style (`docs/balance.md`).
- `node tools/distress-check.mjs [--shot out.png]` (headless Chrome): cash never goes negative; arrears warnings each day; landlord closure on the third close; reopening blocked until paid; paying clears and reopens; arrears paid are booked that day; borrowing, instalment collection and a missed instalment with a late fee; arrears and loan survive a save and reload; bankruptcy exactly when the countdown reaches 7; no console errors.
- `node tools/resale-test.mjs` (6 tests): stock and equipment resale amounts, storeroom before shelf and never more than held, the purchase-return booking, stock held = bought − cost of goods after selling back, equipment as a capital return.
- `node tools/resale-check.mjs [--shot out.png]` (headless Chrome, Kota takeaway): only non-perishables listed; cash rises by exactly the amount shown; stock and capital booked as returns and stock held still reconciles; selling equipment from an open business closes it and it reopens only once bought again; the Manage panel shows the sold item, the reopen reason and the Sell buttons; the stock dialog lists every item, shows the total first and keeps an item tapped out; a save and reload keeps it all; no console errors.
- `node tools/day-report-test.mjs` (10 tests): staff time by role, `workload()` levels and its save cleaning; no report before a close; booked figures and non-zero cost lines in order; lost reasons sorted with zeros dropped; unpaid shown only when something went unpaid; totals; lost reasons and the unpaid note carried from today to yesterday for shop and kitchen ledgers; a save keeps known reasons and a cleaned unpaid note.
- `node tools/day-report-check.mjs [--shot out.png]` (headless Chrome): lost reasons add up to the day's lost sales; a paid day notes nothing unpaid; the day close toast; the Businesses button opens a report labelled as actual results with takings, cost of goods, cost lines, net, customers, lost reasons and cash; a day without cash shows the unpaid bills, the total owed and unpaid wages; both survive a save and reload; no console errors.
- `node tools/service-ledger-test.mjs` (5 tests): `createServiceLedger`, `buyConsumables`, `performService` (list & player-set prices, duplicate tx), `serviceCapacityPerDay`, `closeServiceDay` and cash/consumables reconciliation across Barber Shop, Car Wash, and Hair Salon.
- `node tools/finance-check.mjs [--days 6] [--business spaza|kota|both] [--price-share 1.1] [--shot out.png]` (headless Chrome): every day, each business's booked cost lines equal its own costs, wages equal its staff's salaries, net = takings − cost of goods − costs, the day is in history, the day's charge equals the sum of charged cost lines (excluding maintenance paid on the spot) and the cash moved equals the books; day 5 services the spaza's drinks fridge and reconciles cash and books; the Kota is closed on day 3 and takes nothing while still paying R195; since the start, cash and stock held reconcile; takings equal units sold × the business's own prices; history, cost lines, prices and equipment condition survive a save and reload; no console errors.
